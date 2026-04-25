import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

/**
 * POST /api/whatsapp/messages/discover
 * Discover conversations from the physical phone that don't exist in DB yet
 */
export async function POST(req: NextRequest) {
  const instances = await prisma.whatsAppInstance.findMany({
    where: { status: 'connected' },
  })

  if (instances.length === 0) {
    return NextResponse.json({ error: 'Nenhuma instância conectada' }, { status: 400 })
  }

  let discovered = 0
  let messagesSynced = 0
  let lidResolved = 0

  for (const instance of instances) {
    const chatsResult = await evo.fetchChats(instance.name)
    if (!chatsResult.ok || !Array.isArray(chatsResult.data)) continue

    type EvoChat = {
      remoteJid?: string; id?: string; pushName?: string; profilePicUrl?: string
    }
    const apiChats = chatsResult.data as EvoChat[]

    // Get all existing contacts for this instance
    const existingContacts = await prisma.whatsAppContact.findMany({
      where: { instanceId: instance.id },
      select: { phone: true },
    })
    const existingPhones = new Set((existingContacts as Array<{ phone: string }>).map((c) => c.phone))

    const ownerPhone = instance.phoneNumber
      ? evo.normalizePhone(instance.phoneNumber)
      : null

    for (const chat of apiChats) {
      const jid = chat.remoteJid || chat.id || ''
      if (!jid) continue

      // Skip groups, status broadcast, newsletters, self-chat
      if (evo.isGroupJid(jid)) continue
      if (jid === 'status@broadcast' || jid === '0@s.whatsapp.net') continue
      if (jid.includes('@newsletter')) continue

      let phone: string
      let isLid = false

      if (jid.includes('@s.whatsapp.net')) {
        phone = evo.jidToPhone(jid)
      } else if (evo.isLidJid(jid)) {
        // Try to resolve LID
        const lidNumber = evo.jidToPhone(jid)
        const resolved = await evo.findContactByLid(instance.name, lidNumber)
        if (!resolved || !evo.isValidPhoneNumber(resolved)) continue
        phone = resolved
        isLid = true
        lidResolved++
      } else {
        continue
      }

      // Skip own number
      if (ownerPhone && phone === ownerPhone) continue

      // Normalize
      phone = evo.normalizePhone(phone)
      if (!evo.isValidPhoneNumber(phone)) continue

      // Check if already exists
      if (existingPhones.has(phone)) continue

      // New contact! Create it
      const resolvedJid = `${phone}@s.whatsapp.net`
      const contact = await prisma.whatsAppContact.create({
        data: {
          jid: resolvedJid,
          phone,
          name: chat.pushName || null,
          profilePicUrl: chat.profilePicUrl || null,
          instanceId: instance.id,
          ...(isLid ? { lidPhone: evo.jidToPhone(jid) } : {}),
        },
      })
      existingPhones.add(phone)
      discovered++

      // Sync last 20 messages for this new contact
      try {
        const messagesResult = await evo.fetchMessagesForContact(instance.name, {
          phone,
          jid: resolvedJid,
          lidPhone: isLid ? evo.jidToPhone(jid) : null,
        }, 20)
        if (messagesResult.ok && messagesResult.data) {
          const apiMessages = messagesResult.data as Array<Record<string, unknown>>
          for (const apiMsg of apiMessages) {
            const key = apiMsg.key as Record<string, unknown>
            const message = apiMsg.message as Record<string, unknown>
            if (!key || !message) continue

            const messageId = key.id ? String(key.id) : null
            const extracted = evo.extractMessageContent(message, apiMsg)

            let isFromMe = Boolean(key.fromMe)
            if (!isFromMe && ownerPhone) {
              const participant = String(key.participant || '')
              if (participant) {
                const pPhone = evo.normalizePhone(participant.replace(/@.*/, ''))
                if (pPhone === ownerPhone) isFromMe = true
              }
            }

            // Try media
            let localMediaUrl: string | null = null
            let base64Data = extracted.base64Data
            if (!base64Data && extracted.mediaType) {
              const mediaResult = await evo.getBase64FromMediaMessage(instance.name, {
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
                  base64Data, extracted.mediaMimetype,
                  instance.id, messageId || `discover_${Date.now()}_${messagesSynced}`
                )
              } catch {}
            }

            const ts = apiMsg.messageTimestamp
              ? new Date(Number(apiMsg.messageTimestamp) * 1000)
              : new Date()

            await prisma.whatsAppMessage.create({
              data: {
                contactId: contact.id,
                instanceId: instance.id,
                remoteMessageId: messageId || undefined,
                content: extracted.content || null,
                type: extracted.type,
                mediaUrl: localMediaUrl || extracted.mediaUrl || null,
                mediaMimetype: extracted.mediaMimetype || null,
                mediaFileName: extracted.mediaFileName || null,
                fromMe: isFromMe,
                timestamp: ts,
              },
            })
            messagesSynced++
          }

          // Update lastMessageAt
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
      } catch (err) {
        console.error(`Error syncing messages for discovered contact ${phone}:`, err)
      }
    }
  }

  return NextResponse.json({ discovered, messagesSynced, lidResolved })
}
