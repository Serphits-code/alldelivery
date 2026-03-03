import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Mark contact messages as read
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  await prisma.whatsAppContact.update({
    where: { id },
    data: { unreadCount: 0 },
  })

  return NextResponse.json({ ok: true })
}
