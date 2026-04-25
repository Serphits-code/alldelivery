import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

/**
 * POST /api/whatsapp/messages/sync-all
 * Sync last 50 messages for all recent contacts (last 30 days)
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const instanceId = body.instanceId as string | undefined

  const instances = await prisma.whatsAppInstance.findMany({
    where: {
      status: 'connected',
      ...(instanceId ? { id: instanceId } : {}),
    },
  })

  if (instances.length === 0) {
    return NextResponse.json({ error: 'Nenhuma instância conectada' }, { status: 400 })
  }

  let totalSynced = 0
  let totalContacts = 0

  for (const instance of instances) {
    // Get active contacts from last 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const contacts = await prisma.whatsAppContact.findMany({
      where: {
        instanceId: instance.id,
        lastMessageAt: { gte: thirtyDaysAgo },
        NOT: [
          { jid: { contains: '@lid' } },
          { jid: { contains: '@g.us' } },
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 200,
    })

    const ownerPhone = instance.phoneNumber
      ? evo.normalizePhone(instance.phoneNumber)
      : null

    for (const contact of contacts) {
      try {
        const result = await evo.fetchMessagesForContact(instance.name, contact, 50)
        if (!result.ok || !result.data) continue

        const apiMessages = result.data as Array<Record<string, unknown>>
        if (apiMessages.length === 0) continue

        // Batch deduplication
        const apiMsgIds = apiMessages
          .map((m) => {
            const key = m.key as Record<string, unknown>
            return key?.id ? String(key.id) : null
          })
          .filter(Boolean) as string[]

        const existing = await prisma.whatsAppMessage.findMany({
          where: { remoteMessageId: { in: apiMsgIds } },
          select: { remoteMessageId: true },
        })
        const existingSet = new Set((existing as Array<{ remoteMessageId: string | null }>).map((m) => m.remoteMessageId))

        let contactSynced = 0
        for (const apiMsg of apiMessages) {
          const key = apiMsg.key as Record<string, unknown>
          const message = apiMsg.message as Record<string, unknown>
          if (!key || !message) continue

          const messageId = key.id ? String(key.id) : null
          if (messageId && existingSet.has(messageId)) continue

          const extracted = evo.extractMessageContent(message, apiMsg)

          let isFromMe = Boolean(key.fromMe)
          if (!isFromMe && ownerPhone) {
            const participant = String(key.participant || '')
            if (participant) {
              const pPhone = evo.normalizePhone(participant.replace(/@.*/, ''))
              if (pPhone === ownerPhone) isFromMe = true
            }
          }

          // Try media download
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
                instance.id, messageId || `syncall_${Date.now()}_${contactSynced}`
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
              status: isFromMe ? 'sent' : 'received',
            },
          })
          contactSynced++
        }

        if (contactSynced > 0) {
          totalSynced += contactSynced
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
        totalContacts++
      } catch (err) {
        console.error(`Error syncing messages for contact ${contact.phone}:`, err)
      }
    }
  }

  return NextResponse.json({ totalSynced, totalContacts })
}
