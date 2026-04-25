/**
 * Evolution API Client
 * Handles all communication with the Evolution API for WhatsApp integration.
 * Includes LID resolution, phone normalization, media handling, and more.
 */

import fs from 'fs'
import path from 'path'

const EVOLUTION_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8084'
const EVOLUTION_KEY = process.env.EVOLUTION_API_KEY || ''

export interface EvolutionResponse<T = unknown> {
  ok: boolean
  data?: T
  error?: string
}

export async function apiCall<T = unknown>(
  apiPath: string,
  method = 'GET',
  body?: unknown
): Promise<EvolutionResponse<T>> {
  try {
    const res = await fetch(`${EVOLUTION_URL}${apiPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        apikey: EVOLUTION_KEY,
      },
      body: body ? JSON.stringify(body) : undefined,
    })

    const data = await res.json().catch(() => null)

    if (!res.ok) {
      return { ok: false, error: data?.message || `HTTP ${res.status}` }
    }

    return { ok: true, data: data as T }
  } catch (err) {
    return { ok: false, error: (err as Error).message }
  }
}

// =================== Instance Management ===================

// Evolution API runs inside Docker – "localhost" there means the container itself.
// Use WEBHOOK_URL env var, or fall back to host.docker.internal so the container
// can reach the Next.js dev server running on the Windows host.
const WEBHOOK_URL = process.env.WEBHOOK_URL
  ? process.env.WEBHOOK_URL
  : process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL}/api/whatsapp/webhook`
    : 'http://host.docker.internal:3001/api/whatsapp/webhook'

const WEBHOOK_EVENTS = [
  'MESSAGES_UPSERT',
  'MESSAGES_UPDATE',
  'CONNECTION_UPDATE',
  'CONTACTS_UPSERT',
]

export async function createInstance(instanceName: string) {
  const result = await apiCall('/instance/create', 'POST', {
    instanceName,
    integration: 'WHATSAPP-BAILEYS',
    token: instanceName,
    qrcode: true,
    reject_call: false,
    chatwoot_account_id: null,
    chatwoot_token: null,
    chatwoot_url: null,
    chatwoot_sign_msg: false,
    chatwoot_reopen_conversation: false,
    chatwoot_conversation_pending: false,
  })

  // Auto-configure webhook after creating instance
  if (result.ok) {
    await setWebhook(instanceName).catch(() => {})
  }

  return result
}

export async function setWebhook(instanceName: string) {
  return apiCall(`/webhook/set/${instanceName}`, 'POST', {
    webhook: {
      enabled: true,
      url: WEBHOOK_URL,
      webhookByEvents: false,
      webhookBase64: true,
      events: WEBHOOK_EVENTS,
    },
  })
}

export async function getInstanceStatus(instanceName: string) {
  return apiCall(`/instance/connectionState/${instanceName}`)
}

export async function getQRCode(instanceName: string) {
  return apiCall(`/instance/connect/${instanceName}`)
}

export async function logoutInstance(instanceName: string) {
  return apiCall(`/instance/logout/${instanceName}`, 'DELETE')
}

export async function deleteInstance(instanceName: string) {
  return apiCall(`/instance/delete/${instanceName}`, 'DELETE')
}

export async function restartInstance(instanceName: string) {
  return apiCall(`/instance/restart/${instanceName}`, 'PUT')
}

export async function fetchInstances() {
  return apiCall('/instance/fetchInstances')
}

export async function fetchInstanceInfo(instanceName: string) {
  const result = await apiCall<Record<string, unknown>>(`/instance/fetchInstances?instanceName=${instanceName}`)
  if (!result.ok || !result.data) return null
  const list = Array.isArray(result.data) ? result.data : [result.data]
  const inst = list[0] as Record<string, unknown> | undefined
  return inst || null
}

// =================== Phone Normalization ===================

export function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('0')) {
    digits = digits.substring(1)
  }
  if (!digits.startsWith('55') && digits.length <= 11) {
    digits = '55' + digits
  }
  return digits
}

export function isValidPhoneNumber(phone: string): boolean {
  const clean = phone.replace(/\D/g, '')
  if (clean.length >= 14) return false
  if (clean.length < 8) return false
  if (clean.startsWith('55')) {
    return clean.length >= 12 && clean.length <= 13
  }
  if (clean.length >= 13) return false
  return true
}

export function isLidNumber(phone: string): boolean {
  const clean = phone.replace(/\D/g, '')
  if (clean.length >= 14) return true
  if (clean.length === 13 && !clean.startsWith('55')) {
    return !isValidPhoneNumber(clean)
  }
  return false
}

export function phoneToJid(phone: string): string {
  const normalized = normalizePhone(phone)
  return `${normalized}@s.whatsapp.net`
}

export function buildRemoteJid(phone: string): string {
  const clean = phone.replace(/\D/g, '')
  if (isLidNumber(clean)) {
    return `${clean}@lid`
  }
  return `${clean}@s.whatsapp.net`
}

export function jidToPhone(jid: string): string {
  return jid.split('@')[0]
}

export function isGroupJid(jid: string): boolean {
  return jid.includes('@g.us')
}

export function isLidJid(jid: string): boolean {
  return jid.includes('@lid') || jid.startsWith('lid:')
}

export function getAlternativeBrazilianNumber(phone: string): string | null {
  const clean = phone.replace(/\D/g, '')
  if (clean.length === 13 && clean.startsWith('55')) {
    const ddd = clean.substring(2, 4)
    const mobileDigit = clean.charAt(4)
    const rest = clean.substring(5)
    if (mobileDigit === '9' && rest.length === 8) {
      return `55${ddd}${rest}`
    }
  }
  return null
}

// =================== Messaging ===================

export async function sendText(instanceName: string, number: string, text: string) {
  const phone = normalizePhone(number)
  let result = await apiCall(`/message/sendText/${instanceName}`, 'POST', {
    number: phone,
    text,
  })
  if (!result.ok && result.error?.includes('400')) {
    const alt = getAlternativeBrazilianNumber(phone)
    if (alt) {
      result = await apiCall(`/message/sendText/${instanceName}`, 'POST', {
        number: alt,
        text,
      })
    }
  }
  return result
}

export async function sendMediaMessage(
  instanceName: string,
  number: string,
  base64: string,
  mediaType: 'image' | 'video' | 'audio' | 'document',
  mimetype: string,
  caption?: string,
  fileName?: string
) {
  const phone = normalizePhone(number)

  if (mediaType === 'audio') {
    let result = await apiCall(`/message/sendWhatsAppAudio/${instanceName}`, 'POST', {
      number: phone,
      audio: base64,
      encoding: true,
    })
    if (!result.ok && result.error?.includes('400')) {
      const alt = getAlternativeBrazilianNumber(phone)
      if (alt) {
        result = await apiCall(`/message/sendWhatsAppAudio/${instanceName}`, 'POST', {
          number: alt,
          audio: base64,
          encoding: true,
        })
      }
    }
    return result
  }

  let result = await apiCall(`/message/sendMedia/${instanceName}`, 'POST', {
    number: phone,
    mediatype: mediaType,
    media: base64,
    mimetype,
    caption,
    fileName,
  })
  if (!result.ok && result.error?.includes('400')) {
    const alt = getAlternativeBrazilianNumber(phone)
    if (alt) {
      result = await apiCall(`/message/sendMedia/${instanceName}`, 'POST', {
        number: alt,
        mediatype: mediaType,
        media: base64,
        mimetype,
        caption,
        fileName,
      })
    }
  }
  return result
}

export async function sendMedia(
  instanceName: string,
  number: string,
  mediatype: 'image' | 'video' | 'audio' | 'document',
  media: string,
  caption?: string,
  fileName?: string
) {
  return apiCall(`/message/sendMedia/${instanceName}`, 'POST', {
    number: normalizePhone(number),
    mediatype,
    media,
    caption,
    fileName,
  })
}

export async function sendButtons(
  instanceName: string,
  number: string,
  title: string,
  description: string,
  buttons: { buttonId: string; buttonText: { displayText: string } }[]
) {
  return apiCall(`/message/sendButtons/${instanceName}`, 'POST', {
    number: normalizePhone(number),
    title,
    description,
    buttons,
  })
}

// =================== Contacts / Chat ===================

export async function fetchContacts(instanceName: string) {
  return apiCall(`/chat/findContacts/${instanceName}`, 'POST', { where: {} })
}

export async function fetchChats(instanceName: string) {
  return apiCall(`/chat/findChats/${instanceName}`, 'POST', { where: {} })
}

export interface MessageSyncContactRef {
  phone: string
  jid?: string | null
  lidPhone?: string | null
}

function normalizeRemoteJidCandidate(value: string): string | null {
  const raw = value.trim()
  if (!raw) return null
  if (raw === 'status@broadcast' || raw === '0@s.whatsapp.net') return null
  if (isGroupJid(raw)) return null

  if (raw.includes('@')) {
    if (isLidJid(raw)) {
      const lid = jidToPhone(raw)
      return lid ? `${lid}@lid` : null
    }

    if (raw.includes('@s.whatsapp.net')) {
      const phone = normalizePhone(jidToPhone(raw))
      return isValidPhoneNumber(phone) ? `${phone}@s.whatsapp.net` : null
    }

    return raw
  }

  const clean = raw.replace(/\D/g, '')
  if (!clean) return null
  if (isLidNumber(clean)) return `${clean}@lid`
  if (!isValidPhoneNumber(clean)) return null
  return `${normalizePhone(clean)}@s.whatsapp.net`
}

export function buildMessageSyncRemoteJids(contact: MessageSyncContactRef): string[] {
  const candidates = new Set<string>()

  const addCandidate = (value?: string | null) => {
    if (!value) return
    const remoteJid = normalizeRemoteJidCandidate(value)
    if (remoteJid) candidates.add(remoteJid)
  }

  addCandidate(contact.jid)
  addCandidate(contact.phone)
  addCandidate(contact.lidPhone)

  const altPhone = getAlternativeBrazilianNumber(normalizePhone(contact.phone))
  if (altPhone) addCandidate(altPhone)

  return Array.from(candidates)
}

function getMessageTimestampValue(message: unknown): number {
  const record = message as { messageTimestamp?: unknown }
  const raw = Number(record.messageTimestamp ?? 0)
  return Number.isFinite(raw) && raw > 0 ? raw : 0
}

async function fetchMessagesForRemoteJid(
  instanceName: string,
  remoteJid: string,
  count = 150
): Promise<EvolutionResponse<unknown[]>> {
  const normalizedRemoteJid = normalizeRemoteJidCandidate(remoteJid)
  if (!normalizedRemoteJid) return { ok: true, data: [] }

  const allMessages: unknown[] = []
  const perPage = Math.min(count, 100)
  let page = 1

  while (allMessages.length < count) {
    const result = await apiCall(`/chat/findMessages/${instanceName}`, 'POST', {
      where: { key: { remoteJid: normalizedRemoteJid } },
      limit: perPage,
      page,
    })

    if (!result.ok) {
      return allMessages.length > 0
        ? { ok: true, data: allMessages }
        : { ok: false, error: result.error }
    }

    const data = result.data as Record<string, unknown>
    let records: unknown[] = []
    if (data && typeof data === 'object' && 'messages' in data) {
      const msgs = (data as { messages: { records?: unknown[] } }).messages
      records = msgs?.records || []
    } else if (Array.isArray(data)) {
      records = data
    } else if (Array.isArray(result.data)) {
      records = result.data
    }

    if (records.length === 0) break
    allMessages.push(...records)
    if (records.length < perPage) break
    page++
  }

  return { ok: true, data: allMessages.slice(0, count) }
}

export async function fetchMessages(
  instanceName: string,
  phoneOrRemoteJid: string,
  count = 150
): Promise<EvolutionResponse<unknown[]>> {
  const remoteJid = phoneOrRemoteJid.includes('@')
    ? phoneOrRemoteJid
    : buildRemoteJid(phoneOrRemoteJid)

  return fetchMessagesForRemoteJid(instanceName, remoteJid, count)
}

export async function fetchMessagesForContact(
  instanceName: string,
  contact: MessageSyncContactRef,
  count = 150
): Promise<EvolutionResponse<unknown[]>> {
  const remoteJids = buildMessageSyncRemoteJids(contact)
  if (remoteJids.length === 0) return { ok: true, data: [] }
  if (remoteJids.length === 1) {
    return fetchMessagesForRemoteJid(instanceName, remoteJids[0], count)
  }

  const merged: unknown[] = []
  const seenIds = new Set<string>()
  const seenFallbackKeys = new Set<string>()
  let hasSuccessfulFetch = false
  let lastError: string | undefined

  for (const remoteJid of remoteJids) {
    const result = await fetchMessagesForRemoteJid(instanceName, remoteJid, count)
    if (!result.ok) {
      lastError = result.error
      continue
    }

    hasSuccessfulFetch = true

    for (const rawMessage of result.data || []) {
      const record = rawMessage as {
        key?: Record<string, unknown>
        messageTimestamp?: unknown
        messageType?: unknown
      }

      const messageId = record.key?.id ? String(record.key.id) : ''
      if (messageId) {
        if (seenIds.has(messageId)) continue
        seenIds.add(messageId)
      } else {
        const fallbackKey = [
          remoteJid,
          String(record.messageTimestamp ?? ''),
          String(record.messageType ?? ''),
          String(record.key?.fromMe ?? ''),
        ].join(':')
        if (seenFallbackKeys.has(fallbackKey)) continue
        seenFallbackKeys.add(fallbackKey)
      }

      merged.push(rawMessage)
    }
  }

  if (!hasSuccessfulFetch && lastError) {
    return { ok: false, error: lastError }
  }

  merged.sort((a, b) => getMessageTimestampValue(b) - getMessageTimestampValue(a))
  return { ok: true, data: merged.slice(0, count) }
}

export async function findMessages(
  instanceName: string,
  remoteJid: string,
  limit = 50
) {
  return apiCall(`/chat/findMessages/${instanceName}`, 'POST', {
    where: { key: { remoteJid } },
    limit,
  })
}

export async function markAsRead(instanceName: string, remoteJid: string) {
  return apiCall(`/chat/markMessageAsRead/${instanceName}`, 'PUT', {
    readMessages: [{ remoteJid, id: 'all' }],
  })
}

export async function archiveChat(instanceName: string, remoteJid: string, archive: boolean) {
  return apiCall(`/chat/archiveChat/${instanceName}`, 'PUT', {
    lastMessage: { key: { remoteJid } },
    archive,
  })
}

// =================== Profile Picture ===================

export async function fetchProfilePicUrl(
  instanceName: string,
  phone: string
): Promise<string | null> {
  const number = phone.replace(/\D/g, '')
  const result = await apiCall<{ profilePictureUrl?: string }>(
    `/chat/fetchProfilePictureUrl/${instanceName}`,
    'POST',
    { number }
  )
  return result.ok ? result.data?.profilePictureUrl || null : null
}

export async function getProfilePicture(instanceName: string, number: string) {
  return apiCall(`/chat/fetchProfilePictureUrl/${instanceName}`, 'POST', {
    number: normalizePhone(number),
  })
}

// =================== LID Resolution ===================

export async function findContactByLid(
  instanceName: string,
  lidNumber: string
): Promise<string | null> {
  const lidJid = `${lidNumber}@lid`
  const result = await fetchContacts(instanceName)
  if (!result.ok || !Array.isArray(result.data)) return null

  const contacts = result.data as Array<{
    id?: string
    remoteJid?: string
    pushName?: string
    lid?: string
  }>

  for (const c of contacts) {
    if (c.lid === lidJid || c.id === lidJid) {
      const rjid = c.remoteJid || c.id || ''
      if (rjid.includes('@s.whatsapp.net')) {
        return jidToPhone(rjid)
      }
    }
  }

  for (const c of contacts) {
    if (c.lid === lidNumber || c.id === lidNumber) {
      const rjid = c.remoteJid || c.id || ''
      if (rjid.includes('@s.whatsapp.net')) {
        return jidToPhone(rjid)
      }
    }
  }

  return null
}

export async function resolveLid(
  instanceName: string,
  lidJid: string
): Promise<string | null> {
  return findContactByLid(instanceName, jidToPhone(lidJid))
}

// =================== Media Handling ===================

export async function getBase64FromMediaMessage(
  instanceName: string,
  messageData: {
    key: Record<string, unknown>
    message: Record<string, unknown>
    messageType?: string
  }
): Promise<{ base64: string; mimetype: string; mediaType: string; fileName?: string } | null> {
  try {
    const result = await apiCall<{
      base64?: string
      mimetype?: string
      mediaType?: string
      fileName?: string
    }>(`/chat/getBase64FromMediaMessage/${instanceName}`, 'POST', {
      message: messageData,
      convertToMp4: false,
    })
    if (result.ok && result.data?.base64) {
      return {
        base64: result.data.base64,
        mimetype: result.data.mimetype || 'application/octet-stream',
        mediaType: result.data.mediaType || 'document',
        fileName: result.data.fileName,
      }
    }
  } catch (err) {
    console.error('getBase64FromMediaMessage error:', err)
  }
  return null
}

export async function saveMediaFromBase64(
  base64: string,
  mimetype: string,
  instanceId: string,
  messageId: string
): Promise<string> {
  const ext = getExtensionFromMimetype(mimetype)
  const now = new Date()
  const monthDir = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const safeId = messageId.replace(/[^a-zA-Z0-9_-]/g, '_')
  const filename = `${safeId}${ext}`

  const dir = path.join(process.cwd(), 'public', 'media', 'whatsapp', instanceId, monthDir)
  await fs.promises.mkdir(dir, { recursive: true })

  const filePath = path.join(dir, filename)
  const buffer = Buffer.from(base64, 'base64')
  await fs.promises.writeFile(filePath, buffer)

  return `/api/whatsapp/media/serve/${instanceId}/${monthDir}/${filename}`
}

export async function saveUploadedMedia(
  buffer: Buffer,
  originalName: string,
  instanceId: string
): Promise<{ url: string; fileName: string }> {
  const now = new Date()
  const monthDir = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const timestamp = Date.now()
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_')
  const fileName = `${timestamp}-${safeName}`

  const dir = path.join(process.cwd(), 'public', 'media', 'whatsapp', instanceId, 'sent', monthDir)
  await fs.promises.mkdir(dir, { recursive: true })

  const filePath = path.join(dir, fileName)
  await fs.promises.writeFile(filePath, buffer)

  return {
    url: `/api/whatsapp/media/serve/${instanceId}/sent/${monthDir}/${fileName}`,
    fileName,
  }
}

function getExtensionFromMimetype(mimetype: string): string {
  const map: Record<string, string> = {
    'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
    'audio/ogg': '.ogg', 'audio/ogg; codecs=opus': '.ogg', 'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a', 'audio/amr': '.amr', 'audio/aac': '.aac',
    'video/mp4': '.mp4', 'video/3gpp': '.3gp', 'video/quicktime': '.mov', 'video/webm': '.webm',
    'application/pdf': '.pdf', 'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.ms-excel': '.xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/zip': '.zip', 'text/plain': '.txt',
  }
  return map[mimetype] || '.bin'
}

export function getMimetypeFromExtension(filename: string): string {
  const ext = path.extname(filename).toLowerCase()
  const map: Record<string, string> = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
    '.webp': 'image/webp', '.gif': 'image/gif', '.ogg': 'audio/ogg',
    '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.amr': 'audio/amr', '.aac': 'audio/aac',
    '.mp4': 'video/mp4', '.3gp': 'video/3gpp', '.mov': 'video/quicktime', '.webm': 'video/webm',
    '.pdf': 'application/pdf', '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.zip': 'application/zip', '.txt': 'text/plain',
  }
  return map[ext] || 'application/octet-stream'
}

export function detectMediaType(mimetype: string): 'image' | 'video' | 'audio' | 'document' {
  if (mimetype.startsWith('image/')) return 'image'
  if (mimetype.startsWith('video/')) return 'video'
  if (mimetype.startsWith('audio/')) return 'audio'
  return 'document'
}

// =================== Message Content Extraction ===================

export interface ExtractedContent {
  content: string
  type: string
  mediaType: string | null
  mediaMimetype: string | null
  mediaFileName: string | null
  mediaUrl: string | null
  base64Data: string | null
}

export function extractMessageContent(message: Record<string, unknown>, data?: Record<string, unknown>): ExtractedContent {
  const result: ExtractedContent = {
    content: '', type: 'text', mediaType: null, mediaMimetype: null,
    mediaFileName: null, mediaUrl: null, base64Data: null,
  }

  if (message.conversation) {
    result.content = String(message.conversation)
  } else if (message.extendedTextMessage) {
    const ext = message.extendedTextMessage as Record<string, unknown>
    result.content = String(ext.text || '')
  } else if (message.imageMessage) {
    const img = message.imageMessage as Record<string, unknown>
    result.content = String(img.caption || '')
    result.type = 'image'; result.mediaType = 'image'
    result.mediaMimetype = String(img.mimetype || 'image/jpeg')
    result.mediaUrl = String(img.url || '') || null
    result.base64Data = (data?.base64 as string) || (img.base64 as string) || null
  } else if (message.audioMessage || message.ptvMessage) {
    const audio = (message.audioMessage || message.ptvMessage) as Record<string, unknown>
    result.type = 'audio'; result.mediaType = 'audio'
    result.mediaMimetype = String(audio?.mimetype || 'audio/ogg')
    result.mediaUrl = String(audio?.url || (data?.mediaUrl as string) || '') || null
    result.base64Data = (data?.base64 as string) || (audio?.base64 as string) || null
  } else if (message.videoMessage) {
    const vid = message.videoMessage as Record<string, unknown>
    result.content = String(vid.caption || '')
    result.type = 'video'; result.mediaType = 'video'
    result.mediaMimetype = String(vid.mimetype || 'video/mp4')
    result.mediaUrl = String(vid.url || '') || null
    result.base64Data = (data?.base64 as string) || (vid.base64 as string) || null
  } else if (message.documentMessage) {
    const doc = message.documentMessage as Record<string, unknown>
    result.content = String(doc.caption || '')
    result.type = 'document'; result.mediaType = 'document'
    result.mediaMimetype = String(doc.mimetype || 'application/octet-stream')
    result.mediaFileName = String(doc.fileName || 'Documento')
    result.mediaUrl = String(doc.url || '') || null
    result.base64Data = (data?.base64 as string) || (doc.base64 as string) || null
  } else if (message.documentWithCaptionMessage) {
    const wrapper = message.documentWithCaptionMessage as { message?: { documentMessage?: Record<string, unknown> } }
    const doc = wrapper.message?.documentMessage
    if (doc) {
      result.content = String(doc.caption || '')
      result.type = 'document'; result.mediaType = 'document'
      result.mediaMimetype = String(doc.mimetype || 'application/octet-stream')
      result.mediaFileName = String(doc.fileName || 'Documento')
      result.base64Data = (data?.base64 as string) || (doc.base64 as string) || null
    }
  } else if (message.stickerMessage) {
    result.content = ''; result.type = 'sticker'; result.mediaType = 'image'
    result.mediaMimetype = 'image/webp'
    result.base64Data = (data?.base64 as string) || null
  } else if (message.locationMessage) {
    const loc = message.locationMessage as Record<string, unknown>
    result.content = `📍 Localização: ${loc.degreesLatitude}, ${loc.degreesLongitude}`
  } else if (message.contactMessage) {
    const ct = message.contactMessage as Record<string, unknown>
    result.content = `👤 Contato: ${ct.displayName || 'Contato'}`
  } else if (message.viewOnceMessage || message.viewOnceMessageV2) {
    const inner = (message.viewOnceMessage || message.viewOnceMessageV2) as { message?: Record<string, unknown> }
    if (inner.message?.imageMessage) {
      result.content = '📸 Foto (visualização única)'; result.type = 'image'
    } else if (inner.message?.videoMessage) {
      result.content = '🎬 Vídeo (visualização única)'; result.type = 'video'
    } else {
      result.content = '👁️ Mensagem de visualização única'
    }
  } else if (message.ephemeralMessage) {
    const eph = message.ephemeralMessage as { message?: Record<string, unknown> }
    if (eph.message) return extractMessageContent(eph.message, data)
  }

  return result
}

// =================== Webhook Events ===================

export interface WebhookEvent {
  event: string
  instance: string
  data: Record<string, unknown>
}

export function parseWebhookEvent(body: unknown): WebhookEvent | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  return {
    event: (b.event as string) || '',
    instance: (b.instance as string) || '',
    data: (b.data as Record<string, unknown>) || {},
  }
}

// =================== SSE Streaming ===================

export function getSSEUrl(instanceName: string, events?: string[]): string {
  const evts = events?.join(',') || 'messages.upsert,messages.update,connection.update'
  return `${EVOLUTION_URL}/instance/events/${instanceName}?events=${evts}&apikey=${EVOLUTION_KEY}`
}
