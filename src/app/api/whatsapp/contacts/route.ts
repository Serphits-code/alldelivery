import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

// Throttle: only sync new chats every 30s
let lastChatSync = 0
const CHAT_SYNC_INTERVAL = 30_000

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const shouldSync = searchParams.get('sync') === '1'

  // ---- Optional sync: only callers that explicitly opt in should hit Evolution ----
  const now = Date.now()
  if (shouldSync && now - lastChatSync > CHAT_SYNC_INTERVAL) {
    lastChatSync = now
    try {
      await syncNewChats()
    } catch (err) {
      console.error('[Contacts GET] sync error:', err)
    }
  }

  // Return all valid contacts (no LIDs, groups, status broadcast)
  const contacts = await prisma.whatsAppContact.findMany({
    where: {
      NOT: [
        { jid: { contains: '@lid' } },
        { jid: { contains: '@g.us' } },
        { jid: { contains: 'status@' } },
        { phone: '0' },
      ],
    },
    include: {
      tags: { include: { tag: true } },
      messages: {
        orderBy: { timestamp: 'desc' },
        take: 1,
        select: { id: true, content: true, type: true, fromMe: true, timestamp: true },
      },
    },
    orderBy: [{ lastMessageAt: 'desc' }, { name: 'asc' }],
  })

  // Sort: conversations with lastMessageAt first (by date desc), then rest by name
  contacts.sort((a, b) => {
    if (a.lastMessageAt && !b.lastMessageAt) return -1
    if (!a.lastMessageAt && b.lastMessageAt) return 1
    if (a.lastMessageAt && b.lastMessageAt) {
      return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    }
    return (a.name || a.phone).localeCompare(b.name || b.phone)
  })

  return NextResponse.json(contacts)
}

// Sync chats from Evolution API
export async function POST(req: NextRequest) {
  const { action } = await req.json()

  if (action === 'sync') {
    const instance = await prisma.whatsAppInstance.findFirst()
    if (!instance) {
      return NextResponse.json({ error: 'Nenhuma instância encontrada' }, { status: 400 })
    }

    // Fetch both contacts (real phones) and chats (conversations with previews)
    const [contactsResult, chatsResult] = await Promise.all([
      evo.fetchContacts(instance.name),
      evo.fetchChats(instance.name),
    ])

    // Build phone→contact map from findContacts (these have real phone numbers)
    type EvoContact = { remoteJid?: string; pushName?: string; profilePicUrl?: string }
    const phoneMap = new Map<string, EvoContact>()
    if (contactsResult.ok && Array.isArray(contactsResult.data)) {
      for (const c of contactsResult.data as EvoContact[]) {
        const jid = c.remoteJid || ''
        if (!jid.includes('@s.whatsapp.net')) continue
        const phone = evo.jidToPhone(jid)
        phoneMap.set(phone, c)
      }
    }

    // Process chats
    if (!chatsResult.ok) {
      return NextResponse.json({ error: chatsResult.error }, { status: 500 })
    }

    type EvoChat = {
      remoteJid?: string; id?: string; pushName?: string; profilePicUrl?: string
      updatedAt?: string
      lastMessage?: {
        key?: { fromMe?: boolean; remoteJidAlt?: string; participantAlt?: string }
        pushName?: string; messageType?: string; message?: Record<string, unknown>
      }
    }
    const apiChats = chatsResult.data as EvoChat[]
    if (!Array.isArray(apiChats)) {
      return NextResponse.json({ error: 'Formato inesperado', raw: apiChats }, { status: 500 })
    }

    // Build a pushName→phone lookup from contacts for LID resolution
    const nameToPhone = new Map<string, string>()
    for (const [phone, c] of phoneMap) {
      if (c.pushName && !nameToPhone.has(c.pushName)) {
        nameToPhone.set(c.pushName, phone)
      }
    }

    // Also build a LID→phone lookup from existing DB contacts
    const dbLidMappings = await prisma.whatsAppContact.findMany({
      where: { lidPhone: { not: null } },
      select: { lidPhone: true, phone: true },
    })
    const lidToPhone = new Map<string, string>()
    for (const m of dbLidMappings) {
      if (m.lidPhone) lidToPhone.set(m.lidPhone, m.phone)
    }

    function extractPreview(chat: EvoChat): string | null {
      const msg = chat.lastMessage
      if (!msg) return null
      const type = msg.messageType || ''
      const m = msg.message || {}
      if (type === 'conversation') return (m as { conversation?: string }).conversation || null
      if (type === 'extendedTextMessage') {
        const ext = (m as { extendedTextMessage?: { text?: string } }).extendedTextMessage
        return ext?.text || null
      }
      if (type === 'imageMessage') return '🖼️ Imagem'
      if (type === 'audioMessage' || type === 'pttMessage') return '🎤 Áudio'
      if (type === 'videoMessage') return '🎬 Vídeo'
      if (type === 'documentMessage') return '📄 Documento'
      if (type === 'stickerMessage') return '😄 Sticker'
      if (type === 'locationMessage') return '📍 Localização'
      return null
    }

    function resolveLidToPhone(chat: EvoChat): string | null {
      const lid = chat.remoteJid || ''
      // Strategy 1: remoteJidAlt in lastMessage.key
      const alt = chat.lastMessage?.key?.remoteJidAlt
      if (alt && alt.includes('@s.whatsapp.net')) return evo.jidToPhone(alt)
      // Strategy 2: participantAlt in lastMessage.key
      const pAlt = chat.lastMessage?.key?.participantAlt
      if (pAlt && pAlt.includes('@s.whatsapp.net')) return evo.jidToPhone(pAlt)
      // Strategy 3: DB lidPhone mapping
      const dbPhone = lidToPhone.get(lid) || lidToPhone.get(lid.split('@')[0])
      if (dbPhone) return dbPhone
      // Strategy 4: Match by pushName from incoming message
      const msgName = !chat.lastMessage?.key?.fromMe ? chat.lastMessage?.pushName : null
      if (msgName && msgName !== 'Você' && nameToPhone.has(msgName)) {
        return nameToPhone.get(msgName)!
      }
      return null
    }

    let synced = 0
    for (const c of apiChats) {
      let jid = c.remoteJid || c.id || ''
      if (!jid) continue
      if (evo.isGroupJid(jid)) continue
      if (jid === 'status@broadcast' || jid === '0@s.whatsapp.net') continue

      let phone: string
      let resolvedJid = jid

      if (jid.includes('@lid')) {
        const resolved = resolveLidToPhone(c)
        if (!resolved) continue // Skip truly unresolvable LIDs
        phone = resolved
        resolvedJid = `${phone}@s.whatsapp.net`
      } else {
        phone = evo.jidToPhone(jid)
      }

      const lastMessageAt = c.updatedAt ? new Date(c.updatedAt) : null

      // Get name: prefer contacts API name, then chat pushName, then lastMessage pushName
      const contactInfo = phoneMap.get(phone)
      const chatName = contactInfo?.pushName
        || c.pushName
        || (!c.lastMessage?.key?.fromMe ? c.lastMessage?.pushName : null)
        || null

      const lastMessagePreview = extractPreview(c)
      const isFromMe = c.lastMessage?.key?.fromMe ?? false

      // Use the real JID (resolved from LID) for upsert
      const contact = await prisma.whatsAppContact.upsert({
        where: { jid: resolvedJid },
        update: {
          ...(chatName ? { name: chatName } : {}),
          profilePicUrl: contactInfo?.profilePicUrl || c.profilePicUrl || undefined,
          lastMessageAt: lastMessageAt || undefined,
          // Save LID mapping if we resolved one
          ...(jid.includes('@lid') ? { lidPhone: evo.jidToPhone(jid) } : {}),
        },
        create: {
          jid: resolvedJid,
          phone,
          name: chatName,
          profilePicUrl: contactInfo?.profilePicUrl || c.profilePicUrl || null,
          instanceId: instance.id,
          lastMessageAt: lastMessageAt || undefined,
          ...(jid.includes('@lid') ? { lidPhone: evo.jidToPhone(jid) } : {}),
        },
      })

      if (lastMessagePreview && lastMessageAt) {
        const existingMsg = await prisma.whatsAppMessage.findFirst({
          where: { contactId: contact.id, remoteMessageId: `preview_${resolvedJid}` },
        })
        if (existingMsg) {
          await prisma.whatsAppMessage.update({
            where: { id: existingMsg.id },
            data: { content: lastMessagePreview, timestamp: lastMessageAt, fromMe: isFromMe },
          })
        } else {
          await prisma.whatsAppMessage.create({
            data: {
              remoteMessageId: `preview_${resolvedJid}`,
              contactId: contact.id,
              instanceId: instance.id,
              content: lastMessagePreview,
              type: c.lastMessage?.messageType || 'unknown',
              fromMe: isFromMe,
              timestamp: lastMessageAt,
            },
          })
        }
      }

      synced++
    }

    // Also sync contacts without conversations (from findContacts)
    // so they appear when user searches, but don't set lastMessageAt
    for (const [phone, c] of phoneMap) {
      const jid = c.remoteJid || `${phone}@s.whatsapp.net`
      if (evo.isGroupJid(jid)) continue
      try {
        await prisma.whatsAppContact.upsert({
          where: { jid },
          update: {
            ...(c.pushName ? { name: c.pushName } : {}),
            profilePicUrl: c.profilePicUrl || undefined,
          },
          create: {
            jid,
            phone,
            name: c.pushName || null,
            profilePicUrl: c.profilePicUrl || null,
            instanceId: instance.id,
          },
        })
      } catch { /* duplicate — skip */ }
    }

    await prisma.whatsAppInstance.update({
      where: { id: instance.id },
      data: { status: 'connected' },
    })

    return NextResponse.json({ synced })
  }

  return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
}

/**
 * Lightweight opt-in sync: check Evolution API for recently active chats
 * and create contacts for any we don't have yet.
 */
async function syncNewChats() {
  const instance = await prisma.whatsAppInstance.findFirst({
    where: { status: 'connected' },
  })
  if (!instance) return

  const chatsResult = await evo.fetchChats(instance.name)
  if (!chatsResult.ok || !Array.isArray(chatsResult.data)) return

  type EvoChat = {
    remoteJid?: string; id?: string; pushName?: string
    lastMessage?: { pushName?: string; key?: Record<string, unknown> }
  }
  const chats = chatsResult.data as EvoChat[]

  // Get existing jids for dedup
  const existingContacts = await prisma.whatsAppContact.findMany({
    select: { jid: true },
  })
  const existingJids = new Set(existingContacts.map((c) => c.jid))

  let created = 0
  for (const chat of chats) {
    const jid = chat.remoteJid || chat.id || ''
    if (!jid.includes('@s.whatsapp.net')) continue
    if (existingJids.has(jid)) continue

    const phone = evo.jidToPhone(jid)
    if (!evo.isValidPhoneNumber(phone)) continue

    const pushName = chat.pushName || chat.lastMessage?.pushName || null

    try {
      await prisma.whatsAppContact.create({
        data: {
          jid,
          phone,
          name: pushName || null,
          instanceId: instance.id,
          lastMessageAt: new Date(),
        },
      })
      created++
    } catch { /* duplicate jid — skip */ }

    if (created >= 10) break // Limit per request
  }
}
