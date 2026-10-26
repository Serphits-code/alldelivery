import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type')

    const where: any = { active: true }
    if (type) {
      where.type = type
    }

    const reasons = await prisma.cashierReason.findMany({
      where,
      orderBy: [{ type: 'asc' }, { order: 'asc' }, { title: 'asc' }],
    })

    return NextResponse.json(reasons)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao carregar motivos de caixa' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { type, title, order } = body

    if (!type || !['entrada', 'retirada'].includes(type)) {
      return NextResponse.json({ error: 'Tipo deve ser "entrada" ou "retirada"' }, { status: 400 })
    }

    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Título do motivo é obrigatório' }, { status: 400 })
    }

    const reason = await prisma.cashierReason.create({
      data: {
        type,
        title: title.trim(),
        order: Number(order) || 0,
        active: true,
      },
    })

    return NextResponse.json(reason)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao criar motivo' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { id, title, active, order } = body

    if (!id) {
      return NextResponse.json({ error: 'ID do motivo é obrigatório' }, { status: 400 })
    }

    const data: any = {}
    if (title !== undefined) data.title = title.trim()
    if (active !== undefined) data.active = Boolean(active)
    if (order !== undefined) data.order = Number(order)

    const updated = await prisma.cashierReason.update({
      where: { id },
      data,
    })

    return NextResponse.json(updated)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao atualizar motivo' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })
    }

    await prisma.cashierReason.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao remover motivo' }, { status: 500 })
  }
}
