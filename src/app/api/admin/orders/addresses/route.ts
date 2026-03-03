import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

// GET /api/admin/orders/addresses?phone=5581999999999
// Returns unique previous delivery addresses for a customer phone
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const phone = req.nextUrl.searchParams.get('phone')
  if (!phone) {
    return NextResponse.json({ error: 'phone required' }, { status: 400 })
  }

  // Clean phone: remove non-digits
  const cleanPhone = phone.replace(/\D/g, '')

  const orders = await prisma.order.findMany({
    where: {
      customerPhone: { contains: cleanPhone.slice(-8) }, // match last 8 digits
      customerAddress: { not: '' },
      type: 'delivery',
    },
    select: {
      customerAddress: true,
      addressNumber: true,
      reference: true,
      customerLat: true,
      customerLng: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  })

  // Deduplicate by address string
  const seen = new Set<string>()
  const unique = orders.filter((o) => {
    const key = `${o.customerAddress}|${o.addressNumber || ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 5)

  return NextResponse.json(unique)
}
