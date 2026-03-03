import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await req.json()
  const ingredient = await prisma.ingredient.update({ where: { id }, data: body })
  return NextResponse.json(ingredient)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await prisma.productIngredient.deleteMany({ where: { ingredientId: id } })
  await prisma.ingredient.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
