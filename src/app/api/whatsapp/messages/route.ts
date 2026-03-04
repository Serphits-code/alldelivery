import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'
import fs from 'fs'
import path from 'path'

// Throttle: per-contact sync every 5s (frontend polls every 3s)
const lastSyncMap = new Map<string, number>()
const SYNC_INTERVAL = 5_000

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const contactId = searchParams.get('contactId')
  const limit = Math.min(parseInt(searchParams.get('limit') || '100'), 500)
  const skipSync = searchParams.get('skipSync') === '1'

  if (!contactId) return NextResponse.json({ error: 'contactId required' }, { status: 400 })

  // ---- Inline sync: fetch latest from Evolution API (throttled per contact) ----
  const now = Date.now()
  const lastSync = lastSyncMap.get(contactId) || 0
  if (!skipSync && now - lastSync > SYNC_INTERVAL) {
    lastSyncMap.set(contactId, now)
    try {
      await inlineSync(contactId)
    } catch (err) {
      console.error('[Messages GET] inline sync error:', err)
    }
  }

  const messages = await prisma.whatsAppMessage.findMany({
    where: {
      contactId,
      NOT: { remoteMessageId: { startsWith: 'preview_' } },
    },
    orderBy: { timestamp: 'asc' },
    take: limit,
  })

  return NextResponse.json(messages)
}

/**
 * Quick inline sync: pull recent messages from Evolution API for this contact
 * and save any new ones to DB (including media download).
 * Runs on every GET request to ensure near real-time without webhooks.
 */
async function inlineSync(contactId: string) {
  const contact = await prisma.whatsAppContact.findUnique({
    where: { id: contactId },
    include: { instance: true },
  })
  if (!contact?.instance || contact.instance.status !== 'connected') return
  if (!evo.isValidPhoneNumber(contact.phone)) return

  // Fetch last 20 messages for speed (polling happens every 5s due to throttle)
  const result = await evo.fetchMessages(contact.instance.name, contact.phone, 20)
  if (!result.ok || !result.data) return

  const apiMessages = result.data as Array<Record<string, unknown>>
  if (apiMessages.length === 0) return

  // Batch dedup
  const apiIds = apiMessages
    .map((m) => (m.key as Record<string, unknown>)?.id ? String((m.key as Record<string, unknown>).id) : null)
    .filter(Boolean) as string[]

  const existing = await prisma.whatsAppMessage.findMany({
    where: { remoteMessageId: { in: apiIds } },
    select: { remoteMessageId: true },
  })
  const existingSet = new Set((existing as Array<{ remoteMessageId: string | null }>).map((m) => m.remoteMessageId))

  const ownerPhone = contact.instance.phoneNumber
    ? evo.normalizePhone(contact.instance.phoneNumber)
    : null

  let newCount = 0
  for (const apiMsg of apiMessages) {
    const key = apiMsg.key as Record<string, unknown>
    const message = apiMsg.message as Record<string, unknown>
    if (!key || !message) continue

    const messageId = key.id ? String(key.id) : null
    if (messageId && existingSet.has(messageId)) continue

    const extracted = evo.extractMessageContent(message, apiMsg)

    // Detect fromMe
    let isFromMe = Boolean(key.fromMe)
    if (!isFromMe && ownerPhone) {
      const participant = String(key.participant || '')
      if (participant) {
        const pPhone = evo.normalizePhone(participant.replace(/@.*/, ''))
        if (pPhone === ownerPhone) isFromMe = true
      }
    }

    // Try to download media
    let localMediaUrl: string | null = null
    let base64Data = extracted.base64Data
    if (!base64Data && extracted.mediaType) {
      try {
        const mediaResult = await evo.getBase64FromMediaMessage(contact.instance.name, {
          key: key as Record<string, unknown>,
          message,
          messageType: (apiMsg.messageType as string) || extracted.type + 'Message',
        })
        if (mediaResult?.base64) {
          base64Data = mediaResult.base64
          if (mediaResult.mimetype) extracted.mediaMimetype = mediaResult.mimetype
        }
      } catch {}
    }

    if (base64Data && extracted.mediaType && extracted.mediaMimetype) {
      try {
        localMediaUrl = await evo.saveMediaFromBase64(
          base64Data,
          extracted.mediaMimetype,
          contact.instance.id,
          messageId || `live_${Date.now()}_${newCount}`
        )
      } catch {}
    }

    const ts = apiMsg.messageTimestamp
      ? new Date(Number(apiMsg.messageTimestamp) * 1000)
      : new Date()

    // Update pushName on contact if it's an incoming message
    const pushName = String(apiMsg.pushName || '')
    if (!isFromMe && pushName && pushName !== 'Você' && !contact.name) {
      await prisma.whatsAppContact.update({
        where: { id: contact.id },
        data: { name: pushName },
      }).catch(() => {})
    }

    await prisma.whatsAppMessage.create({
      data: {
        contactId: contact.id,
        instanceId: contact.instance.id,
        remoteMessageId: messageId || undefined,
        content: extracted.content || null,
        type: extracted.type,
        mediaUrl: localMediaUrl || null,
        mediaMimetype: extracted.mediaMimetype || null,
        mediaFileName: extracted.mediaFileName || null,
        fromMe: isFromMe,
        timestamp: ts,
        status: isFromMe ? 'sent' : 'received',
      },
    })
    newCount++
  }

  // Update lastMessageAt + reset unread
  if (newCount > 0) {
    const latest = await prisma.whatsAppMessage.findFirst({
      where: { contactId: contact.id },
      orderBy: { timestamp: 'desc' },
    })
    if (latest) {
      await prisma.whatsAppContact.update({
        where: { id: contact.id },
        data: { lastMessageAt: latest.timestamp },
      })
    }
  }
}

export async function POST(req: NextRequest) {
  const { contactId, content, mediaUrl, mediaType, mediaMimetype } = await req.json()

  const contact = await prisma.whatsAppContact.findUnique({
    where: { id: contactId },
    include: { instance: true },
  })

  if (!contact?.instance) {
    return NextResponse.json({ error: 'Contato ou instância não encontrado' }, { status: 400 })
  }

  let result: evo.EvolutionResponse
  let sentMediaUrl = mediaUrl || null
  let sentMediaType = mediaType || null
  let sentMimetype = mediaMimetype || null

  if (mediaUrl && mediaType) {
    // Read file from disk and convert to base64
    const diskPath = mediaUrlToDiskPath(mediaUrl)
    if (diskPath && fs.existsSync(diskPath)) {
      const fileBuffer = await fs.promises.readFile(diskPath)
      const base64 = fileBuffer.toString('base64')
      const mime = mediaMimetype || evo.getMimetypeFromExtension(diskPath)
      sentMimetype = mime

      result = await evo.sendMediaMessage(
        contact.instance.name,
        contact.phone,
        base64,
        mediaType,
        mime,
        content || undefined,
        mediaType === 'document' ? path.basename(diskPath) : undefined
      )
    } else if (mediaUrl.startsWith('http')) {
      // External URL — use legacy sendMedia
      result = await evo.sendMedia(
        contact.instance.name,
        contact.phone,
        mediaType,
        mediaUrl,
        content || undefined
      )
    } else {
      return NextResponse.json({ error: 'Arquivo de mídia não encontrado' }, { status: 400 })
    }
  } else {
    result = await evo.sendText(contact.instance.name, contact.phone, content)
  }

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 })
  }

  // Capture LID mapping from send response
  const resultData = result.data as Record<string, unknown> | undefined
  const resultKey = resultData?.key as Record<string, unknown> | undefined
  if (resultKey?.remoteJid && String(resultKey.remoteJid).includes('@lid')) {
    const lidNormalized = evo.normalizePhone(String(resultKey.remoteJid).replace(/@.*/, ''))
    await prisma.whatsAppContact.update({
      where: { id: contactId },
      data: { lidPhone: lidNormalized },
    }).catch(() => {})

    // Process pending messages in background
    processPendingInline(lidNormalized, contact.phone, contact.instance.id, contact.instance.name)
  }

  const message = await prisma.whatsAppMessage.create({
    data: {
      contactId,
      instanceId: contact.instance.id,
      remoteMessageId: resultKey?.id ? String(resultKey.id) : undefined,
      content: content || '',
      fromMe: true,
      type: sentMediaType || 'text',
      mediaUrl: sentMediaUrl || null,
      mediaMimetype: sentMimetype || null,
      timestamp: new Date(),
    },
  })

  await prisma.whatsAppContact.update({
    where: { id: contactId },
    data: { lastMessageAt: new Date() },
  })

  return NextResponse.json(message)
}

function mediaUrlToDiskPath(mediaUrl: string): string | null {
  // /api/whatsapp/media/serve/instanceId/... → public/media/whatsapp/instanceId/...
  const prefix = '/api/whatsapp/media/serve/'
  if (mediaUrl.startsWith(prefix)) {
    const relativePath = mediaUrl.substring(prefix.length)
    return path.join(process.cwd(), 'public', 'media', 'whatsapp', relativePath)
  }
  // Direct path under public/
  if (mediaUrl.startsWith('/media/')) {
    return path.join(process.cwd(), 'public', mediaUrl)
  }
  return null
}

async function processPendingInline(lidNumber: string, realPhone: string, instanceId: string, instanceName: string) {
  try {
    const pending = await prisma.whatsAppPendingMessage.findMany({
      where: { lidNumber, instanceId },
    })
    for (const p of pending) {
      await prisma.whatsAppPendingMessage.delete({ where: { id: p.id } }).catch(() => {})
    }
  } catch {}
}
