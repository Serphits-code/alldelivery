import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { normalizePixMode, pixUsesWhatsappConfirmation } from '@/lib/pix-mode'

export async function GET() {
  const setting = await prisma.setting.findUnique({ where: { key: 'pix_mode' } })
  const pixMode = normalizePixMode(setting?.value)

  return NextResponse.json(
    {
      pixMode,
      pixUsesWhatsappConfirmation: pixUsesWhatsappConfirmation(pixMode),
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  )
}