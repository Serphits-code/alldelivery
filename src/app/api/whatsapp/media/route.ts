import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

/**
 * POST /api/whatsapp/media
 * Upload media file for sending via WhatsApp
 * Max 16MB
 */
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado' }, { status: 400 })
    }

    // 16MB limit
    if (file.size > 16 * 1024 * 1024) {
      return NextResponse.json({ error: 'Arquivo muito grande (máx 16MB)' }, { status: 400 })
    }

    // Get connected instance
    const instance = await prisma.whatsAppInstance.findFirst({
      where: { status: 'connected' },
    })
    if (!instance) {
      return NextResponse.json({ error: 'Nenhuma instância conectada' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const { url, fileName } = await evo.saveUploadedMedia(buffer, file.name, instance.id)

    const mimetype = file.type || evo.getMimetypeFromExtension(file.name)
    const mediaType = evo.detectMediaType(mimetype)

    return NextResponse.json({
      url,
      fileName,
      mediaType,
      mimetype,
      size: file.size,
    })
  } catch (err) {
    console.error('Media upload error:', err)
    return NextResponse.json({ error: 'Erro ao fazer upload' }, { status: 500 })
  }
}
