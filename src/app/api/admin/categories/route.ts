import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const categories = await prisma.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { order: 'asc' },
  })
  return NextResponse.json(categories)
}

export async function POST(req: NextRequest) {
  const { name, order, active } = await req.json()
  const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '')

  const cat = await prisma.category.create({
    data: { name, slug, order: order ?? 0, active: active ?? true },
  })

  return NextResponse.json(cat, { status: 201 })
}
