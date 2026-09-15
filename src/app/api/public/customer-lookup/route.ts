import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/public/customer-lookup?phone=51999999999
 * Busca o cliente pelo telefone para preencher dados automaticamente e identificar sua categoria favorita.
 */
export async function GET(req: NextRequest) {
  const rawDigits = req.nextUrl.searchParams.get('phone')?.replace(/\D/g, '') || ''
  if (rawDigits.length < 8) {
    return NextResponse.json({ found: false })
  }

  const searchFragment = rawDigits.slice(-8)

  // Busca pedidos desse telefone (limita a 20 mais recentes para extrair dados e categoria favorita)
  const orders = await prisma.order.findMany({
    where: { customerPhone: { contains: searchFragment } },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: {
      items: {
        include: {
          product: {
            include: {
              category: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
    },
  })

  if (orders.length === 0) {
    return NextResponse.json({ found: false })
  }

  const name = orders[0].customerName

  // Extrair endereços únicos
  const seen = new Set<string>()
  const addresses = orders
    .filter((o) => o.customerAddress)
    .filter((o) => {
      const key = `${o.customerAddress}|${o.addressNumber || ''}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 5)
    .map((o) => ({
      address: o.customerAddress!,
      addressNumber: o.addressNumber || '',
      reference: o.reference || '',
      lat: o.customerLat ?? 0,
      lng: o.customerLng ?? 0,
    }))

  // Contabilizar categoria favorita
  const categoryCounts = new Map<string, number>()
  const categorySlugs = new Map<string, string>()

  for (const o of orders) {
    for (const item of o.items) {
      const cat = item.product?.category
      if (cat?.name) {
        categoryCounts.set(cat.name, (categoryCounts.get(cat.name) || 0) + item.quantity)
        if (cat.slug) categorySlugs.set(cat.name, cat.slug)
      }
    }
  }

  let favoriteCategory: string | null = null
  let favoriteCategoryCount = 0
  for (const [catName, count] of categoryCounts.entries()) {
    if (count > favoriteCategoryCount) {
      favoriteCategory = catName
      favoriteCategoryCount = count
    }
  }

  const favoriteCategorySlug = favoriteCategory ? categorySlugs.get(favoriteCategory) || null : null

  return NextResponse.json({
    found: true,
    name,
    phone: orders[0].customerPhone,
    addresses,
    favoriteCategory,
    favoriteCategorySlug,
    favoriteCategoryCount,
  })
}
