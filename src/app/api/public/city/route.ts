import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Returns the configured city and state for display in the checkout page
export async function GET() {
  const rows = await prisma.setting.findMany({
    where: { key: { in: ['city_name', 'city_state'] } },
  })
  const map: Record<string, string> = {}
  rows.forEach((r) => (map[r.key] = r.value))

  return NextResponse.json({
    city_name: map['city_name'] || '',
    city_state: map['city_state'] || '',
  })
}
