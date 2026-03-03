import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const ingredients = await prisma.ingredient.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json(ingredients)
}

export async function POST(req: NextRequest) {
  const { name } = await req.json()
  const ingredient = await prisma.ingredient.create({ data: { name } })
  return NextResponse.json(ingredient, { status: 201 })
}
