import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import {
  getCategoryIdsInOrder,
  getNormalizedCategoryOrder,
  slugifyCategoryName,
  syncCategoryOrder,
} from '@/lib/category-order'

function getCategoryErrorMessage(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return 'Nome da categoria ja existe'
  }

  return 'Erro ao salvar categoria'
}

async function updateCategory(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await req.json()
    const providedName = typeof body?.name === 'string' ? body.name.trim() : undefined
    const providedActive = typeof body?.active === 'boolean' ? body.active : undefined

    if (body?.name !== undefined && !providedName) {
      return NextResponse.json({ error: 'Nome da categoria e obrigatorio' }, { status: 400 })
    }

    const category = await prisma.$transaction(async (tx) => {
      const currentCategory = await tx.category.findUnique({ where: { id } })

      if (!currentCategory) return null

      const currentOrderIds = await getCategoryIdsInOrder(tx)
      const currentIndex = currentOrderIds.indexOf(id)
      const orderedIds = currentOrderIds.filter((categoryId) => categoryId !== id)
      const targetOrder =
        body?.order === undefined
          ? currentIndex
          : getNormalizedCategoryOrder(body.order, orderedIds.length)

      await tx.category.update({
        where: { id },
        data: {
          name: providedName ?? currentCategory.name,
          slug: providedName ? slugifyCategoryName(providedName) : currentCategory.slug,
          active: providedActive ?? currentCategory.active,
        },
      })

      orderedIds.splice(targetOrder, 0, id)
      await syncCategoryOrder(tx, orderedIds)

      return tx.category.findUnique({ where: { id } })
    })

    if (!category) {
      return NextResponse.json({ error: 'Categoria nao encontrada' }, { status: 404 })
    }

    return NextResponse.json(category)
  } catch (error) {
    return NextResponse.json({ error: getCategoryErrorMessage(error) }, { status: 400 })
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return updateCategory(req, { params })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return updateCategory(req, { params })
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  await prisma.$transaction(async (tx) => {
    await tx.category.delete({ where: { id } })

    const orderedIds = await getCategoryIdsInOrder(tx)
    await syncCategoryOrder(tx, orderedIds)
  })

  return NextResponse.json({ ok: true })
}
