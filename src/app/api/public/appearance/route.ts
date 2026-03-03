import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET /api/public/appearance
// Returns store appearance settings for client-side rendering
export async function GET() {
  const keys = [
    'store_name', 'store_logo', 'primary_color', 'theme_mode',
  ]
  const rows = await prisma.setting.findMany({
    where: { key: { in: keys } },
  })
  const map: Record<string, string> = {}
  rows.forEach((r) => (map[r.key] = r.value))

  return NextResponse.json({
    storeName: map['store_name'] || '',
    storeLogo: map['store_logo'] || '',
    primaryColor: map['primary_color'] || '#3b82f6',
    themeMode: map['theme_mode'] || 'light',
  }, {
    headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
  })
}
