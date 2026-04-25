import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'
import { sseBus } from '@/lib/sse-events'

export async function POST(req: NextRequest) {
  const body = await req.json()
  console.log(`[Webhook] ► Received POST — raw event: ${body?.event || 'unknown'}, instance: ${body?.instance || 'unknown'}`)
  const event = evo.parseWebhookEvent(body)

  if (!event) {
    console.warn('[Webhook] Could not parse event from body')
    return NextResponse.json({ ok: true })
  }

  // Normalize event name: MESSAGES_UPSERT → messages.upsert
  const eventName = event.event.toLowerCase().replace(/_/g, '.')
  console.log(`[Webhook] Event: ${eventName} | Instance: ${event.instance}`)

  const instance = await prisma.whatsAppInstance.findFirst({
    where: { name: event.instance },
  })
  if (!instance) {
    console.warn(`[Webhook] Instance "${event.instance}" not found in DB. Event: ${eventName}`)
    return NextResponse.json({ ok: true })
  }

  try {
    switch (eventName) {
      case 'messages.upsert':
        await handleMessageUpsert(event, instance)
        break

      case 'messages.update':
        await handleMessageUpdate(event)
        break

      case 'connection.update':
        await handleConnectionUpdate(event, instance)
        break

      case 'contacts.upsert':
        await handleContactsUpsert(event, instance)
        break

      default:
        // Unknown event — log for debugging
        console.log(`[Webhook] Unhandled event: ${eventName} for ${event.instance}`)
    }
  } catch (err) {
    console.error(`[Webhook] Error handling ${eventName}:`, err)
  }

  return NextResponse.json({ ok: true })
}

// =================== handleMessageUpsert ===================

async function handleMessageUpsert(
  event: evo.WebhookEvent,
  instance: { id: string; name: string; phoneNumber: string | null }
) {
  const data = event.data as Record<string, unknown>

  // Handle different data formats from Evolution API
  let messages: Record<string, unknown>[]
  if (Array.isArray(data)) {
    messages = data
  } else if (Array.isArray(data.messages)) {
    messages = data.messages as Record<string, unknown>[]
  } else if (data.key) {
    // Single message object
    messages = [data]
  } else {
    messages = [data]
  }

  for (const msg of messages) {
    try {
      await processOneMessage(msg as Record<string, unknown>, instance)
    } catch (err) {
      console.error('[Webhook] Message processing error:', err)
    }
  }
}

async function processOneMessage(
  msg: Record<string, unknown>,
  instance: { id: string; name: string; phoneNumber: string | null }
) {
  const key = msg.key as Record<string, unknown>
  const message = msg.message as Record<string, unknown>
  if (!key || !message) return

  const remoteJid = String(key.remoteJid || '')
  const isFromMe = Boolean(key.fromMe)
  const messageId = String(key.id || '')

  // Skip groups and status broadcast
  if (evo.isGroupJid(remoteJid)) return
  if (remoteJid === 'status@broadcast' || remoteJid === '0@s.whatsapp.net') return

  // ---- Deduplication ----
  if (messageId) {
    const existing = await prisma.whatsAppMessage.findFirst({
      where: { remoteMessageId: messageId },
    })
    if (existing) return
  }

  // ---- Resolve phone (LID handling) ----
  const ownerPhone = instance.phoneNumber ? evo.normalizePhone(instance.phoneNumber) : null
  let phone: string
  let lidNumber: string | null = null
  const isLidJid = evo.isLidJid(remoteJid)

  if (isLidJid) {
    // Extract the real LID from the original remoteJid
    const lidRawFromJid = evo.jidToPhone(remoteJid)
    lidNumber = evo.normalizePhone(lidRawFromJid)

    // Strategy 0: remoteJidAlt
    const altJid = String(key.remoteJidAlt || '')
    if (altJid && altJid.includes('@s.whatsapp.net')) {
      const altPhone = evo.normalizePhone(evo.jidToPhone(altJid))
      if (evo.isValidPhoneNumber(altPhone)) {
        phone = altPhone
        // Save LID→phone mapping
        await saveLidMapping(lidNumber, phone, instance.id)
        await processPendingMessages(lidNumber, phone, instance.id, instance.name)
      } else {
        phone = await resolveLidCascade(lidNumber, instance, key)
        if (!phone) {
          await savePendingMessage(lidNumber, instance.id, msg)
          return
        }
      }
    } else {
      phone = await resolveLidCascade(lidNumber, instance, key)
      if (!phone) {
        await savePendingMessage(lidNumber, instance.id, msg)
        return
      }
    }
  } else {
    phone = evo.normalizePhone(evo.jidToPhone(remoteJid))
  }

  if (!evo.isValidPhoneNumber(phone)) return

  // ---- Robust fromMe detection ----
  let isActuallyFromMe = isFromMe
  if (!isActuallyFromMe && ownerPhone) {
    const participant = String(key.participant || '')
    if (participant) {
      const participantPhone = evo.normalizePhone(participant.replace(/@.*/, ''))
      if (participantPhone === ownerPhone) isActuallyFromMe = true
    }
  }

  // ---- Safe pushName (only from incoming messages) ----
  const pushName = String(msg.pushName || '')
  const safePushName = (!isActuallyFromMe && pushName && pushName !== 'Você') ? pushName : null

  // ---- Extract content + media ----
  const extracted = evo.extractMessageContent(message, msg as Record<string, unknown>)
  let base64Data = extracted.base64Data

  console.log(`[Webhook] Message ${messageId} | type=${extracted.type} | mediaType=${extracted.mediaType} | hasBase64=${!!base64Data} | fromMe=${isActuallyFromMe}`)

  // If media exists but no base64, try fetching from Evolution API
  if (!base64Data && extracted.mediaType && instance.name) {
    console.log(`[Webhook] Fetching media for ${messageId} via getBase64FromMediaMessage...`)
    try {
      const mediaResult = await evo.getBase64FromMediaMessage(instance.name, {
        key: key as Record<string, unknown>,
        message: message,
        messageType: msg.messageType as string || extracted.type + 'Message',
      })
      if (mediaResult?.base64) {
        base64Data = mediaResult.base64
        if (mediaResult.mimetype) extracted.mediaMimetype = mediaResult.mimetype
        console.log(`[Webhook] Media fetched OK for ${messageId} (${extracted.mediaMimetype}, ${base64Data.length} chars)`)
      } else {
        console.warn(`[Webhook] Media fetch returned no base64 for ${messageId}`)
      }
    } catch (err) {
      console.error(`[Webhook] Media fetch error for ${messageId}:`, err)
    }
  }

  // Save media locally
  let localMediaUrl: string | null = null
  if (base64Data && extracted.mediaType && extracted.mediaMimetype) {
    try {
      localMediaUrl = await evo.saveMediaFromBase64(
        base64Data,
        extracted.mediaMimetype,
        instance.id,
        messageId || `${Date.now()}`
      )
    } catch (err) {
      console.error('Error saving media:', err)
    }
  }

  // ---- Upsert Contact ----
  const resolvedJid = `${phone}@s.whatsapp.net`
  const profilePicUrl = !isActuallyFromMe ? (msg.profilePictureUrl as string || undefined) : undefined

  let contact = await prisma.whatsAppContact.findFirst({
    where: { jid: resolvedJid },
  })

  if (contact) {
    contact = await prisma.whatsAppContact.update({
      where: { id: contact.id },
      data: {
        lastMessageAt: new Date(),
        unreadCount: isActuallyFromMe ? undefined : { increment: 1 },
        // Safe name: only update if contact has no name AND message is incoming
        name: (!contact.name && safePushName) ? safePushName : undefined,
        profilePicUrl: profilePicUrl || undefined,
        ...(lidNumber ? { lidPhone: lidNumber } : {}),
      },
    })
  } else {
    // CRITICAL: Never set name on create via webhook pushName
    contact = await prisma.whatsAppContact.create({
      data: {
        jid: resolvedJid,
        phone,
        name: null,
        instanceId: instance.id,
        lastMessageAt: new Date(),
        unreadCount: isActuallyFromMe ? 0 : 1,
        profilePicUrl: profilePicUrl as string || null,
        ...(lidNumber ? { lidPhone: lidNumber } : {}),
      },
    })
  }

  // ---- Merge LID contacts (if LID was previously stored as phone) ----
  if (lidNumber) {
    const lidPhoneContacts = await prisma.whatsAppContact.findMany({
      where: {
        phone: lidNumber,
        id: { not: contact.id },
      },
    })
    for (const lidContact of lidPhoneContacts) {
      await prisma.whatsAppMessage.updateMany({
        where: { contactId: lidContact.id },
        data: { contactId: contact.id },
      })
      await prisma.whatsAppContact.delete({ where: { id: lidContact.id } }).catch(() => {})
    }
  }

  // ---- Create Message ----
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
      fromMe: isActuallyFromMe,
      timestamp: msg.messageTimestamp
        ? new Date(Number(msg.messageTimestamp) * 1000)
        : new Date(),
    },
  })

  // ---- Push real-time SSE notification to connected browser clients ----
  sseBus.publish({ type: 'new_message', contactId: contact.id, fromMe: isActuallyFromMe })
}

// =================== LID Resolution Cascade ===================

async function resolveLidCascade(
  lidNumber: string,
  instance: { id: string; name: string },
  key: Record<string, unknown>
): Promise<string> {
  // Strategy 1: DB lidPhone mapping
  const mappedContact = await prisma.whatsAppContact.findFirst({
    where: {
      OR: [
        { lidPhone: lidNumber },
        { lidPhone: `${lidNumber}@lid` },
      ],
    },
  })
  if (mappedContact && evo.isValidPhoneNumber(mappedContact.phone)) {
    return mappedContact.phone
  }

  // Strategy 2: Evolution API findContacts
  const realPhone = await evo.findContactByLid(instance.name, lidNumber)
  if (realPhone && evo.isValidPhoneNumber(realPhone)) {
    await saveLidMapping(lidNumber, realPhone, instance.id)
    return realPhone
  }

  // Strategy 3: Heuristic — recent outgoing message matching
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000)
  const recentOutgoing = await prisma.whatsAppContact.findMany({
    where: {
      instanceId: instance.id,
      updatedAt: { gte: thirtyMinAgo },
      lidPhone: null,
      messages: {
        some: { fromMe: true },
        none: { fromMe: false },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 1,
  })
  if (recentOutgoing.length === 1) {
    const matched = recentOutgoing[0]
    await saveLidMapping(lidNumber, matched.phone, instance.id)
    await processPendingMessages(lidNumber, matched.phone, instance.id, instance.name)
    return matched.phone
  }

  // Check participantAlt
  const pAlt = String(key.participantAlt || '')
  if (pAlt && pAlt.includes('@s.whatsapp.net')) {
    const pPhone = evo.normalizePhone(evo.jidToPhone(pAlt))
    if (evo.isValidPhoneNumber(pPhone)) {
      await saveLidMapping(lidNumber, pPhone, instance.id)
      return pPhone
    }
  }

  return '' // Unresolved
}

async function saveLidMapping(lidNumber: string, phone: string, instanceId: string) {
  const existing = await prisma.whatsAppContact.findFirst({
    where: { phone, instanceId },
  })
  if (existing) {
    await prisma.whatsAppContact.update({
      where: { id: existing.id },
      data: { lidPhone: lidNumber },
    })
  }
}

async function savePendingMessage(lidNumber: string, instanceId: string, msg: Record<string, unknown>) {
  console.log(`Cannot resolve LID ${lidNumber} — saving to pending messages buffer`)
  await prisma.whatsAppPendingMessage.create({
    data: {
      lidNumber,
      instanceId,
      jsonPayload: JSON.stringify(msg),
    },
  })
}

// =================== Process Pending Messages ===================

async function processPendingMessages(
  lidNumber: string,
  realPhone: string,
  instanceId: string,
  instanceName: string
) {
  const pending = await prisma.whatsAppPendingMessage.findMany({
    where: { lidNumber, instanceId },
  })
  if (pending.length === 0) return

  const instance = await prisma.whatsAppInstance.findUnique({ where: { id: instanceId } })
  if (!instance) return

  for (const pendingMsg of pending) {
    try {
      const msg = JSON.parse(pendingMsg.jsonPayload) as Record<string, unknown>
      const key = msg.key as Record<string, unknown>

      // Check deduplication
      if (key?.id) {
        const existingMsg = await prisma.whatsAppMessage.findFirst({
          where: { remoteMessageId: String(key.id) },
        })
        if (existingMsg) {
          await prisma.whatsAppPendingMessage.delete({ where: { id: pendingMsg.id } })
          continue
        }
      }

      // Process with real phone
      const fakeMsg = { ...msg }
      const fakeKey = { ...(key || {}), remoteJid: `${realPhone}@s.whatsapp.net` }
      ;(fakeMsg as Record<string, unknown>).key = fakeKey

      await processOneMessage(fakeMsg as Record<string, unknown>, instance)
      await prisma.whatsAppPendingMessage.delete({ where: { id: pendingMsg.id } })
    } catch (err) {
      console.error('Error processing pending message:', err)
      // Increment retry count
      const updated = await prisma.whatsAppPendingMessage.update({
        where: { id: pendingMsg.id },
        data: { retryCount: { increment: 1 } },
      })
      if (updated.retryCount > 5) {
        await prisma.whatsAppPendingMessage.delete({ where: { id: pendingMsg.id } })
      }
    }
  }
}

// =================== handleMessageUpdate ===================

async function handleMessageUpdate(event: evo.WebhookEvent) {
  const data = event.data as Record<string, unknown>
  const updates = Array.isArray(data) ? data : [data]

  for (const update of updates) {
    const key = update.key as Record<string, unknown>
    const msgUpdate = update.update as Record<string, unknown>
    if (!key?.id || !msgUpdate) continue

    const messageId = String(key.id)
    const msg = await prisma.whatsAppMessage.findFirst({
      where: { remoteMessageId: messageId },
    })
    if (!msg) continue

    // Update status (delivered, read)
    const status = msgUpdate.status as number
    let statusStr = msg.status
    if (status === 2) statusStr = 'delivered'
    else if (status === 3) statusStr = 'delivered'
    else if (status === 4) statusStr = 'read'

    if (statusStr !== msg.status) {
      await prisma.whatsAppMessage.update({
        where: { id: msg.id },
        data: { status: statusStr },
      })
    }
  }
}

// =================== handleConnectionUpdate ===================

async function handleConnectionUpdate(
  event: evo.WebhookEvent,
  instance: { id: string; name: string; phoneNumber: string | null }
) {
  const data = event.data as Record<string, unknown>
  const state = String(data.state || '')
  const status = state === 'open' ? 'connected' : 'disconnected'

  const updateData: Record<string, unknown> = { status }

  // Capture owner phone number on connection
  if (status === 'connected') {
    const ownerJid = (data.ownerJid || data.wid) as string | undefined
    if (ownerJid) {
      const ownerPhone = evo.normalizePhone(ownerJid.replace(/@.*/, ''))
      if (evo.isValidPhoneNumber(ownerPhone)) {
        updateData.phoneNumber = ownerPhone
      }
    } else if (!instance.phoneNumber) {
      // Try fetching from API
      try {
        const info = await evo.fetchInstanceInfo(instance.name)
        const apiOwnerJid = (info?.ownerJid || info?.owner) as string | undefined
        if (apiOwnerJid) {
          const ownerPhone = evo.normalizePhone(apiOwnerJid.replace(/@.*/, ''))
          if (evo.isValidPhoneNumber(ownerPhone)) {
            updateData.phoneNumber = ownerPhone
          }
        }
      } catch {}
    }
  }

  await prisma.whatsAppInstance.update({
    where: { id: instance.id },
    data: updateData as { status: string; phoneNumber?: string },
  })
}

// =================== handleContactsUpsert ===================

async function handleContactsUpsert(
  event: evo.WebhookEvent,
  instance: { id: string; name: string }
) {
  const data = event.data as Record<string, unknown>
  const contacts = Array.isArray(data) ? data : [data]

  for (const contact of contacts) {
    try {
      const jid = String(contact.id || contact.remoteJid || '')
      if (!jid || evo.isGroupJid(jid) || evo.isLidJid(jid) || jid === 'status@broadcast') continue

      const phone = evo.normalizePhone(evo.jidToPhone(jid))
      if (!evo.isValidPhoneNumber(phone)) continue

      // Trusted names: notify or verifiedName from contacts sync
      const notifyName = (contact.notify || contact.verifiedName) as string | undefined
      const pushName = contact.pushName as string | undefined
      const isTrustedName = !!notifyName
      const contactName = notifyName || pushName || null

      const existingContact = await prisma.whatsAppContact.findFirst({
        where: { jid: `${phone}@s.whatsapp.net` },
      })

      if (existingContact) {
        if (isTrustedName && contactName) {
          // Trusted names (from agenda) can always be saved
          await prisma.whatsAppContact.update({
            where: { id: existingContact.id },
            data: { name: contactName },
          })
        } else if (contactName && !existingContact.name) {
          // pushName-only: save only if contact has incoming messages
          const hasIncoming = await prisma.whatsAppMessage.count({
            where: { contactId: existingContact.id, fromMe: false },
          })
          if (hasIncoming > 0) {
            await prisma.whatsAppContact.update({
              where: { id: existingContact.id },
              data: { name: contactName },
            })
          }
        }
      }
    } catch (err) {
      console.error('Error handling contact upsert:', err)
    }
  }
}
