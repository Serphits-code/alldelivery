import { NextResponse } from 'next/server'
import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'
import sharp from 'sharp'

const UPLOAD_PRESETS = {
  'banner-desktop': { width: 1920, quality: 85 },
  'banner-mobile': { width: 1080, quality: 85 },
  default: { width: 1200, quality: 80 },
} as const

type UploadPreset = keyof typeof UPLOAD_PRESETS

function resolveUploadPreset(rawPreset: FormDataEntryValue | null): UploadPreset {
  if (typeof rawPreset === 'string' && rawPreset in UPLOAD_PRESETS) {
    return rawPreset as UploadPreset
  }
  return 'default'
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado' }, { status: 400 })
    }

    if (file.type && !file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'Envie um arquivo de imagem válido' }, { status: 400 })
    }

    const preset = resolveUploadPreset(formData.get('preset'))
    const { width, quality } = UPLOAD_PRESETS[preset]

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    // Auto-orient and convert to WebP preserving aspect ratio
    const webpBuffer = await sharp(buffer)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer()

    const filename = `${randomUUID()}.webp`
    const uploadDir = join(process.cwd(), 'public', 'uploads')

    await mkdir(uploadDir, { recursive: true })
    await writeFile(join(uploadDir, filename), webpBuffer)

    return NextResponse.json({ url: `/uploads/${filename}` })
  } catch {
    return NextResponse.json({ error: 'Não foi possível processar a imagem enviada' }, { status: 400 })
  }
}
