import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { parseOptionalCost } from '@/lib/utils'

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions)
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'
  const { id } = await params
  const body = await req.json()
  const data: Record<string, unknown> = {}
  if (body.name !== undefined) data.name = body.name
  if (body.price !== undefined) data.price = parseFloat(body.price)
  if (body.active !== undefined) data.active = body.active
  if (isAdmin && body.costPrice !== undefined) data.costPrice = parseOptionalCost(body.costPrice)
  const extra = await prisma.extra.update({ where: { id }, data })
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
