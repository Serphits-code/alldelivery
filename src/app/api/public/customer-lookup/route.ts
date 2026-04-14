import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/public/customer-lookup?phone=51999999999
 * Busca o último pedido do cliente pelo telefone para preencher dados automaticamente.
 * Retorna nome e endereços usados anteriormente.
 */
export async function GET(req: NextRequest) {
  const phone = req.nextUrl.searchParams.get('phone')?.replace(/\D/g, '')
  if (!phone || phone.length < 10) {
    return NextResponse.json({ found: false })
  }

  // Busca pedidos desse telefone (limita a 10 mais recentes para extrair dados)
  const orders = await prisma.order.findMany({
    where: { customerPhone: { contains: phone } },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      customerName: true,
      customerPhone: true,
      customerAddress: true,
      addressNumber: true,
      reference: true,
      customerLat: true,
      customerLng: true,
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

  return NextResponse.json({ found: true, name, addresses })
}
