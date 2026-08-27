import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const comanda = await prisma.comanda.findUnique({
    where: { id },
    include: {
      orders: {
        where: { status: { not: 'cancelado' } },
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            include: {
              product: { select: { name: true, price: true } },
              extras: {
                include: {
                  extra: { select: { name: true, price: true } },
                },
              },
              complements: {
                include: {
                  complement: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    },
  })
  if (!comanda) return NextResponse.json({ error: 'Comanda não encontrada' }, { status: 404 })
  return NextResponse.json(comanda)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await req.json()
  const comanda = await prisma.comanda.update({ where: { id }, data: body })
  return NextResponse.json(comanda)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await prisma.comanda.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
