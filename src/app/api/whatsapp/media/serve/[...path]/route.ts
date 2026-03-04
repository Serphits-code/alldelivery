import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { getMimetypeFromExtension } from '@/lib/evolution-api'

/**
 * GET /api/whatsapp/media/serve/[...path]
 * Serve locally stored WhatsApp media files
 * Path: /api/whatsapp/media/serve/{instanceId}/{monthDir}/{filename}
 * Or:   /api/whatsapp/media/serve/{instanceId}/sent/{monthDir}/{filename}
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: pathSegments } = await params

  if (!pathSegments || pathSegments.length < 3) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  // Security: prevent directory traversal
  for (const segment of pathSegments) {
    if (segment.includes('..') || segment.includes('/') || segment.includes('\\')) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
    }
  }

  const filePath = path.join(
    process.cwd(),
    'public',
    'media',
    'whatsapp',
    ...pathSegments
  )

  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 })
  }

  try {
    const fileBuffer = await fs.promises.readFile(filePath)
    const filename = pathSegments[pathSegments.length - 1]
    const contentType = getMimetypeFromExtension(filename)
    const totalSize = fileBuffer.length

    // Handle Range requests (required for audio/video metadata and seeking)
    const rangeHeader = req.headers.get('range')
    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/)
      if (match) {
        const start = parseInt(match[1], 10)
        const end = match[2] ? parseInt(match[2], 10) : totalSize - 1
        const chunkSize = end - start + 1
        return new NextResponse(fileBuffer.subarray(start, end + 1), {
          status: 206,
          headers: {
            'Content-Type': contentType,
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Content-Length': String(chunkSize),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=86400, immutable',
          },
        })
      }
    }

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(fileBuffer.length),
        'Cache-Control': 'public, max-age=86400, immutable',
        'Accept-Ranges': 'bytes',
      },
    })
  } catch (err) {
    console.error('Error serving media:', err)
    return NextResponse.json({ error: 'Error reading file' }, { status: 500 })
  }
}
