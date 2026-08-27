import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { buildContactDetail, normalizeContactPhoneKey } from '@/lib/admin-contacts'

async function ensureAuthenticated() {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  return null
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ phoneKey: string }> }
) {
  const authError = await ensureAuthenticated()
  if (authError) return authError

  const { phoneKey } = await params
  const normalizedPhoneKey = normalizeContactPhoneKey(phoneKey)
  if (!normalizedPhoneKey) {
    return NextResponse.json({ error: 'Contato inválido' }, { status: 400 })
  }

  const [orders, profile] = await Promise.all([
    prisma.order.findMany({
      where: {
        customerPhone: { not: '' },
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        type: true,
        customerName: true,
        customerPhone: true,
        customerAddress: true,
        addressNumber: true,
        reference: true,
        observations: true,
        paymentMethod: true,
        pixConfirmed: true,
        changeFor: true,
        subtotal: true,
        deliveryFee: true,
        total: true,
        createdAt: true,
        preparedAt: true,
        sentAt: true,
        readyForPickupAt: true,
        deliveredAt: true,
        items: {
          select: {
            id: true,
            quantity: true,
            unitPrice: true,
            totalPrice: true,
            observations: true,
            flavors: true,
            product: {
              select: {
                name: true,
                category: {
                  select: { name: true },
                },
              },
            },
            extras: {
              select: {
                id: true,
                quantity: true,
                price: true,
                nameSnapshot: true,
                extra: {
                  select: { name: true },
                },
              },
            },
            complements: {
              select: {
                id: true,
                complement: {
                  select: { name: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.customerContactProfile.findUnique({
      where: { phoneKey: normalizedPhoneKey },
      select: {
        phoneKey: true,
        notes: true,
        displayNameOverride: true,
      },
    }),
  ])

  const matchingOrders = orders.filter((order) => normalizeContactPhoneKey(order.customerPhone) === normalizedPhoneKey)
  const detail = buildContactDetail(matchingOrders, profile)

  if (!detail) {
    return NextResponse.json({ error: 'Contato não encontrado' }, { status: 404 })
  }

  return NextResponse.json(detail)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ phoneKey: string }> }
) {
  const authError = await ensureAuthenticated()
  if (authError) return authError

  const { phoneKey } = await params
  const normalizedPhoneKey = normalizeContactPhoneKey(phoneKey)
  if (!normalizedPhoneKey) {
    return NextResponse.json({ error: 'Contato inválido' }, { status: 400 })
  }

  const body = await req.json().catch(() => ({}))
  const notes = typeof body.notes === 'string' ? body.notes.trim() : ''
  const displayNameOverride = typeof body.displayNameOverride === 'string'
    ? body.displayNameOverride.trim()
    : ''

  if (!notes && !displayNameOverride) {
    await prisma.customerContactProfile.deleteMany({ where: { phoneKey: normalizedPhoneKey } })
    return NextResponse.json({ phoneKey: normalizedPhoneKey, notes: null, displayNameOverride: null })
  }

  const profile = await prisma.customerContactProfile.upsert({
    where: { phoneKey: normalizedPhoneKey },
    update: {
      notes: notes || null,
      displayNameOverride: displayNameOverride || null,
    },
    create: {
      phoneKey: normalizedPhoneKey,
      notes: notes || null,
      displayNameOverride: displayNameOverride || null,
    },
    select: {
      phoneKey: true,
      notes: true,
      displayNameOverride: true,
      updatedAt: true,
    },
  })

  return NextResponse.json(profile)
}