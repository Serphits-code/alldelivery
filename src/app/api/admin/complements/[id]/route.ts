import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await req.json()
  const complement = await prisma.complement.update({ where: { id }, data: body })
  return NextResponse.json(complement)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await prisma.productComplement.deleteMany({ where: { complementId: id } })
  await prisma.complement.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
