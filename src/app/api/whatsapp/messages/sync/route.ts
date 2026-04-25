import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

/**
 * POST /api/whatsapp/messages/sync
 * Sync messages for a single contact from Evolution API
 */
export async function POST(req: NextRequest) {
  const { contactId } = await req.json()

  if (!contactId) {
    return NextResponse.json({ error: 'contactId required' }, { status: 400 })
  }

  const contact = await prisma.whatsAppContact.findUnique({
    where: { id: contactId },
    include: { instance: true },
  })

  if (!contact?.instance) {
    return NextResponse.json({ error: 'Contato ou instância não encontrado' }, { status: 400 })
  }

  if (contact.instance.status !== 'connected') {
    return NextResponse.json({ error: 'Instância não conectada' }, { status: 400 })
  }

  // Fetch last 150 messages from Evolution API
  const result = await evo.fetchMessagesForContact(contact.instance.name, contact, 150)
  if (!result.ok || !result.data) {
    return NextResponse.json({ error: result.error || 'Erro ao buscar mensagens' }, { status: 500 })
  }

  const apiMessages = result.data as Array<Record<string, unknown>>
  if (apiMessages.length === 0) {
    return NextResponse.json({ synced: 0, total: 0 })
  }

  // Batch deduplication: check which messageIds already exist
  const apiMessageIds = apiMessages
    .map((m) => {
      const key = m.key as Record<string, unknown>
      return key?.id ? String(key.id) : null
    })
    .filter(Boolean) as string[]

  const existingMessages = await prisma.whatsAppMessage.findMany({
    where: { remoteMessageId: { in: apiMessageIds } },
    select: { remoteMessageId: true },
  })
  const existingIdSet = new Set((existingMessages as Array<{ remoteMessageId: string | null }>).map((m) => m.remoteMessageId))

  const ownerPhone = contact.instance.phoneNumber
    ? evo.normalizePhone(contact.instance.phoneNumber)
    : null

  let synced = 0
  for (const apiMsg of apiMessages) {
    const key = apiMsg.key as Record<string, unknown>
    const message = apiMsg.message as Record<string, unknown>
    if (!key || !message) continue

    const messageId = key.id ? String(key.id) : null
    if (messageId && existingIdSet.has(messageId)) continue

    // Extract content
    const extracted = evo.extractMessageContent(message, apiMsg)

    // Detect fromMe robustly
    let isFromMe = Boolean(key.fromMe)
    if (!isFromMe && ownerPhone) {
      const participant = String(key.participant || '')
      if (participant) {
        const pPhone = evo.normalizePhone(participant.replace(/@.*/, ''))
        if (pPhone === ownerPhone) isFromMe = true
      }
    }

    // Try to get media base64
    let localMediaUrl: string | null = null
    let base64Data = extracted.base64Data
    if (!base64Data && extracted.mediaType) {
      const mediaResult = await evo.getBase64FromMediaMessage(contact.instance.name, {
        key: key as Record<string, unknown>,
        message: message,
        messageType: (apiMsg.messageType as string) || extracted.type + 'Message',
      })
      if (mediaResult?.base64) {
        base64Data = mediaResult.base64
        if (mediaResult.mimetype) extracted.mediaMimetype = mediaResult.mimetype
      }
    }

    if (base64Data && extracted.mediaType && extracted.mediaMimetype) {
      try {
        localMediaUrl = await evo.saveMediaFromBase64(
          base64Data,
          extracted.mediaMimetype,
          contact.instance.id,
          messageId || `sync_${Date.now()}_${synced}`
        )
      } catch {}
    }

    // Parse timestamp
    const ts = apiMsg.messageTimestamp
      ? new Date(Number(apiMsg.messageTimestamp) * 1000)
      : new Date()

    await prisma.whatsAppMessage.create({
      data: {
        contactId: contact.id,
        instanceId: contact.instance.id,
        remoteMessageId: messageId || undefined,
        content: extracted.content || null,
        type: extracted.type,
        mediaUrl: localMediaUrl || extracted.mediaUrl || null,
        mediaMimetype: extracted.mediaMimetype || null,
        mediaFileName: extracted.mediaFileName || null,
        fromMe: isFromMe,
        timestamp: ts,
        status: isFromMe ? 'sent' : 'received',
      },
    })
    synced++
  }

  // Update lastMessageAt
  if (synced > 0) {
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

  return NextResponse.json({ synced, total: apiMessages.length })
}
