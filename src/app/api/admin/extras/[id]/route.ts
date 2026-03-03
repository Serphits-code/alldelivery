import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await req.json()
  if (body.price !== undefined) body.price = parseFloat(body.price)
  const extra = await prisma.extra.update({ where: { id }, data: body })
  return NextResponse.json(extra)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await prisma.productExtra.deleteMany({ where: { extraId: id } })
  await prisma.extra.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
