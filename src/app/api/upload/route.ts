import { NextResponse } from 'next/server'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'
import sharp from 'sharp'

export async function POST(req: Request) {
  const formData = await req.formData()
  const file = formData.get('file') as File | null

  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })

  const bytes = await file.arrayBuffer()
  const buffer = Buffer.from(bytes)

  // Convert to WebP with quality 80 and max 1200px wide
  const webpBuffer = await sharp(buffer)
    .resize({ width: 1200, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()

  const filename = `${randomUUID()}.webp`
  const uploadDir = join(process.cwd(), 'public', 'uploads')

  // Ensure directory exists
  const { mkdir } = await import('fs/promises')
  await mkdir(uploadDir, { recursive: true })

  await writeFile(join(uploadDir, filename), webpBuffer)

  return NextResponse.json({ url: `/uploads/${filename}` })
}
