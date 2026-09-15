import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const idsParam = searchParams.get('ids')

    const where = idsParam
      ? { id: { in: idsParam.split(',').filter(Boolean) } }
      : {}

    const products = await prisma.product.findMany({
      where,
      select: { id: true, image: true },
    })

    const map: Record<string, string> = {}
    products.forEach((p) => {
      if (p.image) {
        map[p.id] = p.image
      }
    })

    return NextResponse.json(map)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
