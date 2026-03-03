import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const setting = await prisma.setting.findUnique({
    where: { key: 'delivery_enabled' },
  })
  return NextResponse.json(
    { open: setting?.value === 'true' },
    {
      headers: {
        // Never cache — always fresh
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  )
}
