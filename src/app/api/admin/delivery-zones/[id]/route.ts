import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await req.json()
  if (body.fee !== undefined) body.fee = parseFloat(body.fee)

  const zone = await prisma.deliveryZone.update({ where: { id }, data: body })
  return NextResponse.json(zone)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await prisma.deliveryZone.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
