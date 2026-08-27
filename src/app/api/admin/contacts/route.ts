import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { buildContactList, type ContactSort } from '@/lib/admin-contacts'

const VALID_SORTS = new Set<ContactSort>(['recent', 'frequent', 'spent'])

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value || '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const searchParams = req.nextUrl.searchParams
  const sortParam = searchParams.get('sort')
  const sort = VALID_SORTS.has(sortParam as ContactSort) ? (sortParam as ContactSort) : 'recent'
  const page = parsePositiveInt(searchParams.get('page'), 1)
  const pageSize = parsePositiveInt(searchParams.get('pageSize'), 20)
  const staleDays = searchParams.get('staleDays') ? parsePositiveInt(searchParams.get('staleDays'), 0) : null
  const hasNotes = searchParams.get('hasNotes') === 'true' || searchParams.get('hasNotes') === '1'

  const [orders, profiles] = await Promise.all([
    prisma.order.findMany({
      where: {
        customerPhone: { not: '' },
      },
      select: {
        id: true,
        status: true,
        customerName: true,
        customerPhone: true,
        total: true,
        createdAt: true,
        items: {
          select: {
            product: {
              select: {
                category: {
                  select: { name: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.customerContactProfile.findMany({
      select: {
        phoneKey: true,
        notes: true,
        displayNameOverride: true,
      },
    }),
  ])

  const data = buildContactList(orders, profiles, {
    query: searchParams.get('q') || undefined,
    sort,
    staleDays,
    hasNotes,
    page,
    pageSize,
  })

  return NextResponse.json(data)
}