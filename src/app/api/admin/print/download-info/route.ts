import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'

export const dynamic = 'force-dynamic'

export async function GET() {
  const filePath = path.join(process.cwd(), 'public', 'downloads', 'AllDelivery-Print-Setup.exe')
  const zipPath = path.join(process.cwd(), 'public', 'downloads', 'alldelivery-print-win.zip')

  const portablePath = path.join(process.cwd(), 'public', 'downloads', 'AllDelivery-Print-Portable.exe')

  let exeInfo = null
  let portableInfo = null

  if (fs.existsSync(filePath)) {
    const stats = fs.statSync(filePath)
    exeInfo = {
      filename: 'AllDelivery-Print-Setup.exe',
      url: '/downloads/AllDelivery-Print-Setup.exe',
      sizeBytes: stats.size,
      sizeFormatted: `${(stats.size / (1024 * 1024)).toFixed(1)} MB`,
      updatedAt: stats.mtime.toISOString(),
    }
  }

  if (fs.existsSync(portablePath)) {
    const stats = fs.statSync(portablePath)
    portableInfo = {
      filename: 'AllDelivery-Print-Portable.exe',
      url: '/downloads/AllDelivery-Print-Portable.exe',
      sizeBytes: stats.size,
      sizeFormatted: `${(stats.size / (1024 * 1024)).toFixed(1)} MB`,
      updatedAt: stats.mtime.toISOString(),
    }
  }

  return NextResponse.json({
    available: !!(exeInfo || portableInfo),
    exe: exeInfo,
    portable: portableInfo,
    version: '1.0.0',
  })
}
