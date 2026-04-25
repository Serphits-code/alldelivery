import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import {
  categoryOrderBy,
  getCategoryIdsInOrder,
  getNormalizedCategoryOrder,
  slugifyCategoryName,
  syncCategoryOrder,
} from '@/lib/category-order'

async function listCategories() {
  return prisma.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: categoryOrderBy,
  })
}

function getCategoryErrorMessage(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return 'Nome da categoria ja existe'
  }

  return 'Erro ao salvar categoria'
}

export async function GET() {
  const categories = await listCategories()
  return NextResponse.json(categories)
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const name = typeof body?.name === 'string' ? body.name.trim() : ''

    if (!name) {
      return NextResponse.json({ error: 'Nome da categoria e obrigatorio' }, { status: 400 })
    }

    const category = await prisma.$transaction(async (tx) => {
      const orderedIds = await getCategoryIdsInOrder(tx)
      const targetOrder = getNormalizedCategoryOrder(body?.order, orderedIds.length)

      const createdCategory = await tx.category.create({
        data: {
          name,
          slug: slugifyCategoryName(name),
          order: targetOrder,
          active: body?.active ?? true,
        },
      })

      const nextOrderedIds = [...orderedIds]
      nextOrderedIds.splice(targetOrder, 0, createdCategory.id)
      await syncCategoryOrder(tx, nextOrderedIds)

      return createdCategory
    })

    return NextResponse.json(category, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: getCategoryErrorMessage(error) }, { status: 400 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json()
    const orderedIds = body?.orderedIds

    if (!Array.isArray(orderedIds) || !orderedIds.every((id) => typeof id === 'string')) {
      return NextResponse.json({ error: 'Lista de categorias invalida' }, { status: 400 })
    }

    const existingIds = await getCategoryIdsInOrder(prisma)
    const uniqueOrderedIds = [...new Set(orderedIds)]

    if (
      uniqueOrderedIds.length !== existingIds.length ||
      !existingIds.every((id) => uniqueOrderedIds.includes(id))
    ) {
      return NextResponse.json({ error: 'Lista de categorias invalida' }, { status: 400 })
    }

    const categories = await prisma.$transaction(async (tx) => {
      await syncCategoryOrder(tx, uniqueOrderedIds)

      return tx.category.findMany({
        include: { _count: { select: { products: true } } },
        orderBy: categoryOrderBy,
      })
    })

    return NextResponse.json(categories)
  } catch {
    return NextResponse.json({ error: 'Erro ao reordenar categorias' }, { status: 400 })
  }
}
