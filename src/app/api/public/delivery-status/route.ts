import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const [deliverySetting, houseSetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'delivery_enabled' } }),
    prisma.setting.findUnique({ where: { key: 'house_enabled' } }),
  ])

  const deliveryOpen = deliverySetting?.value === 'true'
  const houseOpen = houseSetting ? houseSetting.value === 'true' : true

  return NextResponse.json(
    {
      open: deliveryOpen,
      deliveryOpen,
      houseOpen,
    },
    {
      headers: {
        // Never cache — always fresh
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  )
}
