import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'
import fs from 'fs'
import path from 'path'

/**
 * POST /api/whatsapp/catalog/send
 * Send product catalog images to a WhatsApp contact
 * Body: { contactId, images: [{ url, productName }], caption? }
 * Max 20 images per request
 */
export async function POST(req: NextRequest) {
  const { contactId, images, caption } = await req.json()

  if (!contactId || !images || !Array.isArray(images) || images.length === 0) {
    return NextResponse.json({ error: 'contactId e images são obrigatórios' }, { status: 400 })
  }

  if (images.length > 20) {
    return NextResponse.json({ error: 'Máximo de 20 imagens por vez' }, { status: 400 })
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

  const sent: string[] = []
  const failed: string[] = []

  for (let i = 0; i < images.length; i++) {
    const img = images[i] as { url: string; productName?: string }
    if (!img.url) continue

    try {
      let base64: string
      let mimetype = 'image/jpeg'

      if (img.url.startsWith('http://') || img.url.startsWith('https://')) {
        // External URL: download with timeout
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 15000)
        try {
          const res = await fetch(img.url, { signal: controller.signal })
          clearTimeout(timeout)
          if (!res.ok) { failed.push(img.url); continue }
          const buffer = Buffer.from(await res.arrayBuffer())
          base64 = buffer.toString('base64')
          mimetype = res.headers.get('content-type') || 'image/jpeg'
        } catch {
          clearTimeout(timeout)
          failed.push(img.url)
          continue
        }
      } else {
        // Local file
        let diskPath: string
        if (img.url.startsWith('/api/whatsapp/media/serve/')) {
          diskPath = path.join(process.cwd(), 'public', 'media', 'whatsapp',
            img.url.replace('/api/whatsapp/media/serve/', ''))
        } else if (img.url.startsWith('/media/')) {
          diskPath = path.join(process.cwd(), 'public', img.url)
        } else {
          diskPath = path.join(process.cwd(), 'public', img.url)
        }

        if (!fs.existsSync(diskPath)) { failed.push(img.url); continue }
        const buffer = await fs.promises.readFile(diskPath)
        base64 = buffer.toString('base64')
        mimetype = evo.getMimetypeFromExtension(diskPath)
      }

      // Send: caption only on 1st image
      const imgCaption = (i === 0 && caption) ? caption : undefined
      const result = await evo.sendMediaMessage(
        contact.instance.name,
        contact.phone,
        base64,
        'image',
        mimetype,
        imgCaption
      )

      if (result.ok) {
        // Save message in DB
        const resultData = result.data as Record<string, unknown> | undefined
        const resultKey = resultData?.key as Record<string, unknown> | undefined

        await prisma.whatsAppMessage.create({
          data: {
            contactId,
            instanceId: contact.instance.id,
            remoteMessageId: resultKey?.id ? String(resultKey.id) : undefined,
            content: imgCaption || (img.productName ? `📦 ${img.productName}` : ''),
            type: 'image',
            mediaUrl: img.url,
            mediaMimetype: mimetype,
            fromMe: true,
            timestamp: new Date(),
          },
        })
        sent.push(img.url)
      } else {
        failed.push(img.url)
      }

      // Delay 500ms between sends for album grouping
      if (i < images.length - 1) {
        await new Promise((r) => setTimeout(r, 500))
      }
    } catch {
      failed.push(img.url)
    }
  }

  // Update lastMessageAt
  if (sent.length > 0) {
    await prisma.whatsAppContact.update({
      where: { id: contactId },
      data: { lastMessageAt: new Date() },
    })
  }

  return NextResponse.json({ sent: sent.length, failed: failed.length, total: images.length })
}
