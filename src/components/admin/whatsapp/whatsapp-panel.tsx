'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Search, Send, Paperclip, Mic, Phone, ArrowLeft,
  MessageCircle, Wifi, WifiOff, X, Play, Pause, FileText,
  Image as ImageIcon, Video, Trash2
} from 'lucide-react'
import { formatPhone, cn } from '@/lib/utils'

// ===================== Types =====================

interface Contact {
  id: string
  name: string | null
  phone: string
  profilePicUrl: string | null
  unreadCount: number
  lastMessageAt: string | null
  instance: { sellerName: string } | null
  messages?: { id: string; content: string | null; type: string; fromMe: boolean; timestamp: string }[]
}

interface Message {
  id: string
  content: string | null
  mediaUrl: string | null
  type: string | null
  mediaFileName: string | null
  mediaMimetype: string | null
  fromMe: boolean
  timestamp: string
  status: string
}

interface Props {
  onSelectContact: (contact: { id: string; name: string | null; phone: string }) => void
  selectedContactId: string | null
  prefillPhone?: string
  prefillMessage?: string
  onPrefillConsumed?: () => void
}

// ===================== Audio Player Component =====================

function AudioPlayer({ src, fromMe }: { src: string; fromMe: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const infiniteDuration = duration === Infinity || duration === 0

  const toggle = () => {
    const a = audioRef.current
    if (!a) return
    if (playing) { a.pause() } else { a.play().catch(() => {}) }
    setPlaying(!playing)
  }

  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    const onTime = () => {
      setCurrentTime(a.currentTime)
      if (a.duration && isFinite(a.duration)) {
        setDuration(a.duration)
      }
    }
    const onMeta = () => { if (a.duration && isFinite(a.duration)) setDuration(a.duration) }
    const onEnd = () => { setPlaying(false); setCurrentTime(0) }
    const onError = () => { console.warn('Audio load error for:', src) }
    a.addEventListener('timeupdate', onTime)
    a.addEventListener('loadedmetadata', onMeta)
    a.addEventListener('durationchange', onMeta)
    a.addEventListener('ended', onEnd)
    a.addEventListener('error', onError)
    return () => {
      a.removeEventListener('timeupdate', onTime)
      a.removeEventListener('loadedmetadata', onMeta)
      a.removeEventListener('durationchange', onMeta)
      a.removeEventListener('ended', onEnd)
      a.removeEventListener('error', onError)
    }
  }, [src])

  const formatDur = (s: number) => {
    if (!s || !isFinite(s)) return '0:00'
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = audioRef.current
    if (!a || !isFinite(a.duration) || !a.duration) return
    const rect = e.currentTarget.getBoundingClientRect()
    const pct = (e.clientX - rect.left) / rect.width
    a.currentTime = pct * a.duration
  }

  const progress = infiniteDuration ? 0 : (currentTime / duration) * 100

  return (
    <div className="flex items-center gap-2 min-w-[200px]">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        onClick={toggle}
        className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-colors',
          fromMe ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-gray-500 hover:bg-gray-600 text-white'
        )}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div
          className="h-1.5 bg-gray-300 dark:bg-gray-600 rounded-full cursor-pointer relative"
          onClick={handleSeek}
        >
          <div
            className={cn('h-full rounded-full transition-all', fromMe ? 'bg-green-600' : 'bg-gray-500 dark:bg-gray-400')}
            style={{
              width: infiniteDuration && playing ? '100%' : `${progress}%`,
              transition: infiniteDuration ? 'none' : undefined,
            }}
          />
        </div>
        <span className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5 block">
          {playing ? formatDur(currentTime) : (infiniteDuration ? '0:00' : formatDur(duration))}
        </span>
      </div>
    </div>
  )
}

// ===================== Main Panel =====================

export function WhatsAppPanel({ onSelectContact, selectedContactId, prefillPhone, prefillMessage, onPrefillConsumed }: Props) {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [activeContact, setActiveContact] = useState<Contact | null>(null)
  const [search, setSearch] = useState('')
  const [newMessage, setNewMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [showContactList, setShowContactList] = useState(true)
  const [instances, setInstances] = useState<{ id: string; name: string; status: string }[]>([])
  const [instancesLoaded, setInstancesLoaded] = useState(false)
  const [qrCode, setQrCode] = useState<string | null>(null)
  const [connectingWA, setConnectingWA] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)

  // Media / Attachment state
  const [attachFile, setAttachFile] = useState<File | null>(null)
  const [attachPreview, setAttachPreview] = useState<string | null>(null)
  const [attachType, setAttachType] = useState<string>('document')

  // Audio recording state
  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const qrPollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const isAtBottomRef = useRef(true)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const activeContactRef = useRef<Contact | null>(null)
  const isConnectedRef = useRef(false)

  // Keep ref in sync so intervals can use latest
  activeContactRef.current = activeContact

  // ---- Data fetching ----

  const fetchContacts = useCallback(async (): Promise<Contact[]> => {
    try {
      const res = await fetch('/api/whatsapp/contacts?limit=100')
      if (res.ok) {
        const data = await res.json()
        const list: Contact[] = data.contacts || data
        setContacts(list)
        return list
      }
    } catch {}
    return []
  }, [])

  const fetchMessages = useCallback(async (contactId: string) => {
    try {
      const res = await fetch(`/api/whatsapp/messages?contactId=${contactId}&limit=100`)
      if (res.ok) {
        const data = await res.json()
        setMessages(data.messages || data)
      }
    } catch {}
  }, [])

  const fetchInstances = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/whatsapp/instances')
      if (res.ok) {
        const list = await res.json()
        setInstances(list)
        const connected = list.some((i: { status: string }) => i.status === 'connected')
        isConnectedRef.current = connected
        setInstancesLoaded(true)
        return connected
      }
    } catch {}
    setInstancesLoaded(true)
    return false
  }, [])

  // ---- Effects ----

  useEffect(() => {
    ;(async () => {
      // Fetch instances first — only load contacts if already connected
      const connected = await fetchInstances()
      if (connected) {
        await fetchContacts()
      }
    })()

    // Polling fallback (backup if SSE or webhooks lag behind)
    const interval = setInterval(() => {
      fetchInstances()
      if (isConnectedRef.current) fetchContacts()
    }, 20000)

    // ---- SSE: real-time push from webhook ----
    let es: EventSource | null = null
    let sseRetryTimeout: ReturnType<typeof setTimeout> | null = null

    const connectSSE = () => {
      es = new EventSource('/api/whatsapp/events')

      es.addEventListener('new_message', (e) => {
        try {
          const payload = JSON.parse(e.data) as { contactId: string; fromMe: boolean }
          // Refresh active contact messages immediately
          if (activeContactRef.current?.id === payload.contactId) {
            fetchMessages(payload.contactId)
          }
          // Always refresh contacts list to update unread counts + order
          fetchContacts()
        } catch {}
      })

      es.addEventListener('contact_update', () => { fetchContacts() })
      es.addEventListener('connection_update', () => { fetchInstances() })

      es.onerror = () => {
        es?.close()
        // Reconnect after 3s
        sseRetryTimeout = setTimeout(connectSSE, 3000)
      }
    }

    connectSSE()

    return () => {
      clearInterval(interval)
      if (sseRetryTimeout) clearTimeout(sseRetryTimeout)
      es?.close()
      if (qrPollRef.current) clearInterval(qrPollRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (activeContact) {
      fetchMessages(activeContact.id)
      // SSE handles real-time; keep a lighter fallback poll for stale sessions.
      const interval = setInterval(() => {
        if (activeContactRef.current) fetchMessages(activeContactRef.current.id)
      }, 15000)
      return () => clearInterval(interval)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeContact?.id])

  // Clear data when WhatsApp disconnects (e.g. SSE connection_update or polling)
  useEffect(() => {
    if (!instancesLoaded) return
    const isConnected = instances.some((i) => i.status === 'connected')
    isConnectedRef.current = isConnected
    if (!isConnected) {
      setContacts([])
      setMessages([])
      setActiveContact(null)
    }
  }, [instances, instancesLoaded])

  // Handle phone-only prefill (deep link from pedidos)
  useEffect(() => {
    if (!prefillPhone || prefillMessage) return
    if (!contacts.length) return
    const cleanPhone = prefillPhone.replace(/\D/g, '')
    const match = contacts.find((c) => {
      const cp = c.phone.replace(/\D/g, '')
      return cp.endsWith(cleanPhone.slice(-8)) || cleanPhone.endsWith(cp.slice(-8))
    })
    if (match) {
      handleSelectContact(match)
      onPrefillConsumed?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillPhone, prefillMessage, contacts.length])

  // Handle prefill from PIX card click
  useEffect(() => {
    if (!prefillPhone || !prefillMessage) return
    // Find the contact by phone number (last 8 digits match)
    const cleanPhone = prefillPhone.replace(/\D/g, '')
    const match = contacts.find((c) => {
      const cp = c.phone.replace(/\D/g, '')
      return cp.endsWith(cleanPhone.slice(-8)) || cleanPhone.endsWith(cp.slice(-8))
    })
    if (match) {
      handleSelectContact(match)
      setNewMessage(prefillMessage)
      onPrefillConsumed?.()
      // Force a delayed fetch to ensure chat view is fresh after programmatic contact switch
      setTimeout(() => fetchMessages(match.id), 300)
    } else {
      // Contact not in list — still prefill message
      setNewMessage(prefillMessage)
      onPrefillConsumed?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillPhone, prefillMessage, contacts.length])

  useEffect(() => {
    if (isAtBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages])

  // ---- Sync ----

  const syncContacts = async () => {
    setSyncing(true)
    try {
      const res = await fetch('/api/whatsapp/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      })
      if (res.ok) {
        await fetchContacts()
        await fetchInstances()
        setConnectError(null)
      } else {
        const d = await res.json().catch(() => ({}))
        setConnectError(d.error || 'Erro ao sincronizar contatos')
      }
    } catch (err) {
      setConnectError('Erro: ' + (err as Error).message)
    } finally {
      setSyncing(false)
    }
  }

  // ---- Connect / Disconnect ----

  const handleConnect = async () => {
    setConnectingWA(true)
    setConnectError(null)
    try {
      let inst = instances[0]
      if (!inst) {
        const res = await fetch('/api/whatsapp/instances', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', instanceName: 'alldelivery' }),
        })
        if (res.ok) { inst = await res.json(); await fetchInstances() }
        else {
          const d = await res.json().catch(() => ({}))
          setConnectError(d.error || 'Erro ao criar instância.')
          return
        }
      }
      if (!inst) { setConnectError('Não foi possível criar instância.'); return }

      const sr = await fetch('/api/whatsapp/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'status', instanceId: inst.id }),
      })
      if (sr.ok) {
        const sd = await sr.json()
        const state = sd?.instance?.state || sd?.state
        if (state === 'open') {
          setConnectingWA(false)
          await syncContacts()
          return
        }
      }

      const res = await fetch('/api/whatsapp/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'connect', instanceId: inst.id }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setConnectError(d.error || 'Erro ao conectar.')
        return
      }
      const data = await res.json()

      const stateFromConnect = data?.instance?.state || data?.state
      if (stateFromConnect === 'open') {
        setConnectingWA(false)
        await syncContacts()
        return
      }

      const b64 = data?.base64 || data?.qrcode?.base64 || data?.qr?.base64
      if (b64) {
        setQrCode(b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`)
      } else {
        setConnectError('QR Code não retornado.')
        return
      }

      if (qrPollRef.current) clearInterval(qrPollRef.current)
      qrPollRef.current = setInterval(async () => {
        try {
          const pr = await fetch('/api/whatsapp/instances', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'status', instanceId: inst.id }),
          })
          if (pr.ok) {
            const pd = await pr.json()
            if ((pd?.instance?.state || pd?.state) === 'open') {
              clearInterval(qrPollRef.current!)
              qrPollRef.current = null
              setQrCode(null)
              await syncContacts()
            }
          }
        } catch {}
      }, 3000)
    } catch (err) {
      setConnectError('Erro: ' + (err as Error).message)
    } finally { setConnectingWA(false) }
  }

  const handleDisconnect = async () => {
    const inst = instances[0]
    if (!inst) return
    await fetch('/api/whatsapp/instances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disconnect', instanceId: inst.id }),
    }).catch(() => {})
    // Clear all conversation state immediately so a new account doesn't see stale data
    setContacts([])
    setMessages([])
    setActiveContact(null)
    fetchInstances()
  }

  // ---- Contact select ----

  const handleSelectContact = (contact: Contact) => {
    isAtBottomRef.current = true  // always scroll to bottom when switching contacts
    setActiveContact(contact)
    setShowContactList(false)
    onSelectContact({ id: contact.id, name: contact.name, phone: contact.phone })
    fetch(`/api/whatsapp/contacts/${contact.id}/read`, { method: 'POST' }).catch(() => {})
  }

  // ---- Send text message ----

  const handleSend = async () => {
    const contact = activeContactRef.current || activeContact
    if (!contact) return
    if (!newMessage.trim() && !attachFile) return
    const msgText = newMessage
    setLoading(true)
    try {
      if (attachFile) {
        await handleSendMedia()
      } else {
        setNewMessage('')
        const res = await fetch('/api/whatsapp/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contactId: contact.id,
            content: msgText,
          }),
        })
        if (!res.ok) {
          // Restore message on failure so user can retry
          setNewMessage(msgText)
        }
        // Always refresh messages — the server may have processed even on non-200
        fetchMessages(contact.id)
        // Delayed refresh to catch async webhook/sync updates
        setTimeout(() => {
          if (activeContactRef.current?.id === contact.id) {
            fetchMessages(contact.id)
          }
        }, 1500)
      }
    } catch {
      setNewMessage(msgText)
    } finally {
      setLoading(false)
    }
  }

  // ---- File attachment ----

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    let type = 'document'
    if (file.type.startsWith('image/')) type = 'image'
    else if (file.type.startsWith('video/')) type = 'video'
    else if (file.type.startsWith('audio/')) type = 'audio'

    setAttachFile(file)
    setAttachType(type)

    if (type === 'image') {
      const reader = new FileReader()
      reader.onload = (ev) => setAttachPreview(ev.target?.result as string)
      reader.readAsDataURL(file)
    } else {
      setAttachPreview(null)
    }

    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const clearAttachment = () => {
    setAttachFile(null)
    setAttachPreview(null)
    setAttachType('document')
  }

  const handleSendMedia = async () => {
    if (!attachFile || !activeContact) return

    // 1. Upload file
    const formData = new FormData()
    formData.append('file', attachFile)
    formData.append('instanceId', instances[0]?.id || '')

    const uploadRes = await fetch('/api/whatsapp/media', {
      method: 'POST',
      body: formData,
    })

    if (!uploadRes.ok) {
      clearAttachment()
      return
    }

    const uploadData = await uploadRes.json()

    // 2. Send message with media reference
    const res = await fetch('/api/whatsapp/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contactId: activeContact.id,
        content: newMessage || undefined,
        mediaUrl: uploadData.url,
        mediaType: uploadData.mediaType || attachType,
        mediaMimetype: uploadData.mimetype,
      }),
    })

    if (res.ok) {
      setNewMessage('')
      clearAttachment()
      fetchMessages(activeContact.id)
    }
  }

  // ---- Audio recording ----

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

      // Choose best supported format
      let mimeType = 'audio/webm'
      if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
        mimeType = 'audio/webm;codecs=opus'
      } else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
        mimeType = 'audio/ogg;codecs=opus'
      } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = 'audio/mp4'
      }

      const recorder = new MediaRecorder(stream, { mimeType })
      audioChunksRef.current = []

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(audioChunksRef.current, { type: mimeType })
        if (blob.size > 0 && activeContactRef.current) {
          await sendAudioBlob(blob, mimeType)
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start(250)
      setIsRecording(true)
      setRecordingTime(0)

      recordTimerRef.current = setInterval(() => {
        setRecordingTime((t) => t + 1)
      }, 1000)
    } catch (err) {
      console.error('Mic access error:', err)
      alert('Não foi possível acessar o microfone. Verifique as permissões do navegador.')
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
    setIsRecording(false)
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
  }

  const cancelRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.ondataavailable = null
      mediaRecorderRef.current.onstop = null
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop()
      }
      mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop())
    }
    audioChunksRef.current = []
    setIsRecording(false)
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
  }

  const sendAudioBlob = async (blob: Blob, mimeType: string) => {
    if (!activeContactRef.current) return
    setLoading(true)
    try {
      const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'm4a' : 'webm'
      const filename = `audio_${Date.now()}.${ext}`

      const formData = new FormData()
      formData.append('file', blob, filename)
      formData.append('instanceId', instances[0]?.id || '')

      const uploadRes = await fetch('/api/whatsapp/media', {
        method: 'POST',
        body: formData,
      })
      if (!uploadRes.ok) return

      const uploadData = await uploadRes.json()

      const res = await fetch('/api/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: activeContactRef.current.id,
          mediaUrl: uploadData.url,
          mediaType: 'audio',
          mediaMimetype: mimeType,
        }),
      })

      if (res.ok && activeContactRef.current) {
        fetchMessages(activeContactRef.current.id)
      }
    } catch (err) {
      console.error('Send audio error:', err)
    } finally {
      setLoading(false)
    }
  }

  // ---- Helpers ----

  const filteredContacts = contacts.filter(
    (c) =>
      !search ||
      c.name?.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search)
  )

  const formatTime = (ts: string) => {
    const d = new Date(ts)
    const now = new Date()
    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000)
    if (diffDays === 0) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    if (diffDays === 1) return 'Ontem'
    if (diffDays < 7) return d.toLocaleDateString('pt-BR', { weekday: 'short' })
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  }

  const formatDay = (ts: string) =>
    new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

  const formatRecTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`

  // Group messages by date
  const groupedMessages: { date: string; messages: Message[] }[] = []
  messages.forEach((msg) => {
    const date = formatDay(msg.timestamp)
    const last = groupedMessages[groupedMessages.length - 1]
    if (last && last.date === date) last.messages.push(msg)
    else groupedMessages.push({ date, messages: [msg] })
  })

  // ---- Render message media ----

  const renderMedia = (msg: Message) => {
    const url = msg.mediaUrl
    const type = msg.type || ''
    const mime = msg.mediaMimetype || ''

    // ---- With media URL ----
    if (url) {
      // Image
      if (type === 'image' || (mime.startsWith('image/') && !mime.includes('webp'))) {
        return (
          <img
            src={url}
            alt=""
            className="rounded-lg mb-1 max-w-full max-h-64 object-cover cursor-pointer"
            onClick={() => window.open(url, '_blank')}
            loading="lazy"
          />
        )
      }

      // Sticker
      if (type === 'sticker' || mime === 'image/webp') {
        return (
          <img
            src={url}
            alt="sticker"
            className="w-32 h-32 object-contain"
            loading="lazy"
          />
        )
      }

      // Video
      if (type === 'video' || mime.startsWith('video/')) {
        return (
          <video
            src={url}
            controls
            preload="metadata"
            className="rounded-lg mb-1 max-w-full max-h-64"
          />
        )
      }

      // Audio / PTT
      if (type === 'audio' || type === 'ptt' || mime.startsWith('audio/') || mime.includes('ogg')) {
        return <AudioPlayer src={url} fromMe={msg.fromMe} />
      }

      // Document / other files
      return (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'flex items-center gap-2 px-3 py-2 rounded-lg mb-1 text-sm',
            msg.fromMe ? 'bg-green-200/60' : 'bg-gray-100 dark:bg-gray-800'
          )}
        >
          <FileText className="w-5 h-5 text-blue-500 flex-shrink-0" />
          <span className="truncate text-blue-700 underline">
            {msg.mediaFileName || 'Documento'}
          </span>
        </a>
      )
    }

    // ---- No media URL — show fallback indicators for typed messages ----
    if (type === 'audio' || type === 'ptt') {
      return (
        <div className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-lg mb-1 text-sm',
          msg.fromMe ? 'bg-green-200/30' : 'bg-gray-50 dark:bg-gray-800'
        )}>
          <Mic className="w-5 h-5 text-gray-400 dark:text-gray-500 flex-shrink-0" />
          <span className="text-gray-500 dark:text-gray-400 italic">Áudio (mídia indisponível)</span>
        </div>
      )
    }
    if (type === 'image') {
      return (
        <div className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-lg mb-1 text-sm',
          msg.fromMe ? 'bg-green-200/30' : 'bg-gray-50 dark:bg-gray-800'
        )}>
          <ImageIcon className="w-5 h-5 text-gray-400 dark:text-gray-500 flex-shrink-0" />
          <span className="text-gray-500 dark:text-gray-400 italic">Imagem (mídia indisponível)</span>
        </div>
      )
    }
    if (type === 'video') {
      return (
        <div className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-lg mb-1 text-sm',
          msg.fromMe ? 'bg-green-200/30' : 'bg-gray-50 dark:bg-gray-800'
        )}>
          <Video className="w-5 h-5 text-gray-400 dark:text-gray-500 flex-shrink-0" />
          <span className="text-gray-500 dark:text-gray-400 italic">Vídeo (mídia indisponível)</span>
        </div>
      )
    }
    if (type === 'sticker') {
      return (
        <div className="w-32 h-32 bg-gray-100 dark:bg-gray-800 rounded-lg flex items-center justify-center">
          <span className="text-3xl">🏷️</span>
        </div>
      )
    }
    if (type === 'document') {
      return (
        <div className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-lg mb-1 text-sm',
          msg.fromMe ? 'bg-green-200/30' : 'bg-gray-50 dark:bg-gray-800'
        )}>
          <FileText className="w-5 h-5 text-gray-400 dark:text-gray-500 flex-shrink-0" />
          <span className="text-gray-500 dark:text-gray-400 italic">{msg.mediaFileName || 'Documento'} (mídia indisponível)</span>
        </div>
      )
    }

    return null
  }

  // ---- Contact preview text ----

  const getContactPreview = (contact: Contact) => {
    const lastMsg = contact.messages?.[0]
    if (!lastMsg) return formatPhone(contact.phone)
    const prefix = lastMsg.fromMe ? '✓ ' : ''
    const t = lastMsg.type
    if (t === 'audio' || t === 'ptt') return `${prefix}🎤 Áudio`
    if (t === 'image') return `${prefix}📷 Imagem`
    if (t === 'video') return `${prefix}🎥 Vídeo`
    if (t === 'document') return `${prefix}📄 Documento`
    if (t === 'sticker') return `${prefix}🏷️ Sticker`
    if (t === 'location') return `${prefix}📍 Localização`
    if (t === 'contact') return `${prefix}👤 Contato`
    if (lastMsg.content) return `${prefix}${lastMsg.content}`
    return formatPhone(contact.phone)
  }

  // ==================================================
  // ==================== RENDER ======================
  // ==================================================

  return (
    <div className="flex h-full">
      {/* ===== Contact List ===== */}
      <div className={cn(
        'w-[17rem] xl:w-80 border-r border-gray-200 dark:border-gray-700 flex flex-col bg-white dark:bg-gray-900',
        !showContactList && 'hidden md:flex'
      )}>
        <div className="p-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-500" />
            <input
              type="text"
              placeholder="Buscar conversa..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-9 text-sm"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {syncing && (
            <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 border-b border-blue-100 text-xs text-blue-600">
              <svg className="animate-spin w-3 h-3" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
              Carregando conversas...
            </div>
          )}
          {filteredContacts.map((contact) => (
            <div
              key={contact.id}
              onClick={() => handleSelectContact(contact)}
              className={cn(
                'flex items-center gap-3 px-4 py-3 cursor-pointer border-b border-gray-50 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors',
                activeContact?.id === contact.id && 'bg-primary-100 dark:bg-gray-700'
              )}
            >
              <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 flex-shrink-0 text-sm font-bold overflow-hidden">
                {contact.profilePicUrl ? (
                  <img src={contact.profilePicUrl} alt="" className="w-full h-full object-cover rounded-full" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} />
                ) : (
                  contact.name?.charAt(0).toUpperCase() || '?'
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <p className="font-medium text-sm text-gray-900 dark:text-white truncate">
                    {contact.name || formatPhone(contact.phone)}
                  </p>
                  {contact.lastMessageAt && (
                    <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0 ml-2">
                      {formatTime(contact.lastMessageAt)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{getContactPreview(contact)}</p>
                  {contact.unreadCount > 0 && (
                    <span className="bg-green-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0 ml-2">
                      {contact.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}

          {filteredContacts.length === 0 && !syncing && (
            <div className="text-center py-8 text-gray-400 dark:text-gray-500 text-sm">
              Nenhuma conversa encontrada
            </div>
          )}
        </div>

        {/* Connection status */}
        {(() => {
          const connected = instances.find((i) => i.status === 'connected')
          return (
            <div className="border-t p-3 bg-gray-50 dark:bg-gray-800">
              {connected ? (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-green-600" />
                    <span className="text-xs text-green-700 font-medium">WhatsApp conectado</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={syncContacts}
                      disabled={syncing}
                      className="text-xs text-primary-600 hover:text-primary-800 hover:underline disabled:opacity-50"
                    >
                      {syncing ? 'Sincronizando...' : 'Sincronizar'}
                    </button>
                    <button
                      onClick={handleDisconnect}
                      className="text-xs text-red-500 hover:text-red-700 hover:underline"
                    >
                      Desconectar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <button
                    onClick={handleConnect}
                    disabled={connectingWA}
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {connectingWA ? (
                      <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Conectando...</>
                    ) : (
                      <><WifiOff className="w-4 h-4" /> Conectar WhatsApp</>
                    )}
                  </button>
                  {connectError && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {connectError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })()}
      </div>

      {/* ===== Chat Area ===== */}
      <div className={cn(
        'flex-1 flex flex-col',
        showContactList && !activeContact && 'hidden md:flex'
      )}>
        {activeContact ? (
          <>
            {/* Chat Header */}
            <div className="h-14 border-b border-gray-200 dark:border-gray-700 flex items-center px-4 gap-3 bg-gray-50 dark:bg-gray-800">
              <button
                onClick={() => { setShowContactList(true); setActiveContact(null) }}
                className="md:hidden p-1"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 text-sm font-bold overflow-hidden">
                {activeContact.profilePicUrl ? (
                  <img src={activeContact.profilePicUrl} alt="" className="w-full h-full object-cover rounded-full" />
                ) : (
                  activeContact.name?.charAt(0).toUpperCase() || '?'
                )}
              </div>
              <div className="flex-1">
                <p className="font-medium text-sm">
                  {activeContact.name || formatPhone(activeContact.phone)}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{formatPhone(activeContact.phone)}</p>
              </div>
              <a href={`tel:${activeContact.phone}`} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full">
                <Phone className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              </a>
            </div>

            {/* Messages */}
            <div
              ref={messagesContainerRef}
              className="flex-1 overflow-y-auto relative"
              onScroll={(e) => {
                const el = e.currentTarget
                isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
              }}
            >
              {/* + pattern — subtle in light, invisible in dark */}
              <div
                className="absolute inset-0 pointer-events-none dark:opacity-0"
                style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23e5e7eb\' fill-opacity=\'0.4\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")' }}
              />
            <div className="relative px-4 py-3 space-y-4">
              {groupedMessages.map((group) => (
                <div key={group.date}>
                  <div className="flex justify-center mb-3">
                    <span className="bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-xs px-3 py-1 rounded-full shadow-sm">
                      {group.date}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {group.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={cn('flex', msg.fromMe ? 'justify-end' : 'justify-start')}
                      >
                        <div
                          className={cn(
                            'max-w-[75%] rounded-lg px-3 py-2 shadow-sm',
                            msg.fromMe
                              ? 'bg-green-100 dark:bg-green-900/30 text-gray-900 dark:text-gray-100 rounded-br-none'
                              : 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white rounded-bl-none'
                          )}
                        >
                          {renderMedia(msg)}
                          {msg.content && (
                            <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                          )}
                          <div className="flex items-center justify-end gap-1 mt-0.5">
                            <span className="text-[10px] text-gray-500 dark:text-gray-400">
                              {formatTime(msg.timestamp)}
                            </span>
                            {msg.fromMe && (
                              <span className={cn('text-[10px]', msg.status === 'read' ? 'text-blue-500' : 'text-gray-400 dark:text-gray-500')}>
                                {msg.status === 'read' ? '✓✓' : msg.status === 'delivered' ? '✓✓' : '✓'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            </div>

            {/* Attachment preview bar */}
            {attachFile && (
              <div className="border-t border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-4 py-2 flex items-center gap-3">
                {attachPreview ? (
                  <img src={attachPreview} alt="" className="w-16 h-16 rounded-lg object-cover" />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                    {attachType === 'video' && <Video className="w-6 h-6 text-gray-500 dark:text-gray-400" />}
                    {attachType === 'audio' && <Mic className="w-6 h-6 text-gray-500 dark:text-gray-400" />}
                    {attachType === 'document' && <FileText className="w-6 h-6 text-gray-500 dark:text-gray-400" />}
                    {attachType === 'image' && <ImageIcon className="w-6 h-6 text-gray-500 dark:text-gray-400" />}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">{attachFile.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {(attachFile.size / 1024).toFixed(0)} KB &middot; {attachType}
                  </p>
                </div>
                <button onClick={clearAttachment} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full">
                  <Trash2 className="w-4 h-4 text-red-500" />
                </button>
              </div>
            )}

            {/* Input area */}
            <div className="border-t border-gray-200 dark:border-gray-700 p-3 bg-gray-50 dark:bg-gray-800">
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar"
                onChange={handleFileSelect}
              />

              {isRecording ? (
                /* Recording UI */
                <div className="flex items-center gap-3">
                  <button
                    onClick={cancelRecording}
                    className="p-2 hover:bg-red-100 rounded-full"
                    title="Cancelar"
                  >
                    <Trash2 className="w-5 h-5 text-red-500" />
                  </button>
                  <div className="flex-1 flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-sm font-medium text-red-600">
                      Gravando {formatRecTime(recordingTime)}
                    </span>
                  </div>
                  <button
                    onClick={stopRecording}
                    className="p-2.5 bg-green-500 text-white rounded-full hover:bg-green-600 transition-colors"
                    title="Enviar áudio"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                </div>
              ) : (
                /* Normal input UI */
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full transition-colors"
                    title="Anexar arquivo"
                  >
                    <Paperclip className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                  </button>
                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                    placeholder={attachFile ? 'Legenda (opcional)...' : 'Digite uma mensagem...'}
                    className="input flex-1"
                  />
                  {newMessage.trim() || attachFile ? (
                    <button
                      onClick={handleSend}
                      disabled={loading}
                      className="p-2 bg-green-500 text-white rounded-full hover:bg-green-600 disabled:opacity-50 transition-colors"
                      title="Enviar"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  ) : (
                    <button
                      onClick={startRecording}
                      disabled={loading}
                      className="p-2 bg-green-500 text-white rounded-full hover:bg-green-600 disabled:opacity-50 transition-colors"
                      title="Gravar áudio"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-400 dark:text-gray-500">
            <div className="text-center">
              <MessageCircle className="w-16 h-16 mx-auto mb-3 opacity-50" />
              <p className="text-lg">Selecione um contato para iniciar</p>
            </div>
          </div>
        )}
      </div>

      {/* QR Code Modal */}
      {qrCode && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl relative">
            <button
              onClick={() => { setQrCode(null); if (qrPollRef.current) { clearInterval(qrPollRef.current); qrPollRef.current = null } }}
              className="absolute top-3 right-3 p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full"
            >
              <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
            </button>
            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-3">
              <MessageCircle className="w-6 h-6 text-green-600" />
            </div>
            <h3 className="font-bold text-lg mb-1">Escanear QR Code</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Abra o WhatsApp → <strong>Dispositivos Conectados</strong> → <strong>Conectar dispositivo</strong>
            </p>
            <img src={qrCode} alt="QR Code WhatsApp" className="mx-auto w-64 h-64 rounded-xl border" />
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-4 flex items-center justify-center gap-1">
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse inline-block" />
              Aguardando conexão…
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
