import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import {
  bannerOrderBy,
  bannerWithProductInclude,
  getBannerIdsInOrder,
  getNormalizedBannerOrder,
  normalizeOptionalText,
  syncBannerOrder,
  validateBannerProductId,
} from '@/lib/banner-order'

async function listBanners() {
  return prisma.banner.findMany({
    include: bannerWithProductInclude,
    orderBy: bannerOrderBy,
  })
}

export async function GET() {
  const banners = await listBanners()
  return NextResponse.json(banners)
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const title = normalizeOptionalText(body?.title) ?? null
    const desktopImage = normalizeOptionalText(body?.desktopImage) ?? null
    const mobileImage = normalizeOptionalText(body?.mobileImage) ?? null
    const productId = normalizeOptionalText(body?.productId) ?? null
    const active = typeof body?.active === 'boolean' ? body.active : true

    if (!desktopImage && !mobileImage) {
      return NextResponse.json(
        { error: 'Envie ao menos uma imagem (Desktop 16:9 ou Celular 1:1)' },
        { status: 400 }
      )
    }

    if (!(await validateBannerProductId(prisma, productId))) {
      return NextResponse.json({ error: 'Produto selecionado não encontrado' }, { status: 400 })
    }

    const banner = await prisma.$transaction(async (tx) => {
      const orderedIds = await getBannerIdsInOrder(tx)
      const targetOrder = getNormalizedBannerOrder(body?.order, orderedIds.length)

      const created = await tx.banner.create({
        data: {
          title,
          desktopImage,
          mobileImage,
          productId,
          order: targetOrder,
          active,
        },
      })

      const nextOrderedIds = [...orderedIds]
      nextOrderedIds.splice(targetOrder, 0, created.id)
      await syncBannerOrder(tx, nextOrderedIds)

      return tx.banner.findUnique({
        where: { id: created.id },
        include: bannerWithProductInclude,
      })
    })

    return NextResponse.json(banner, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Erro ao criar banner' }, { status: 400 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json()
    const orderedIds = body?.orderedIds

    if (!Array.isArray(orderedIds) || !orderedIds.every((id) => typeof id === 'string')) {
      return NextResponse.json({ error: 'Lista de banners inválida' }, { status: 400 })
    }

    const existingIds = await getBannerIdsInOrder(prisma)
    const uniqueOrderedIds = [...new Set(orderedIds)]

    if (
      uniqueOrderedIds.length !== existingIds.length ||
      !existingIds.every((id) => uniqueOrderedIds.includes(id))
    ) {
      return NextResponse.json({ error: 'Lista de banners inválida' }, { status: 400 })
    }

    const banners = await prisma.$transaction(async (tx) => {
      await syncBannerOrder(tx, uniqueOrderedIds)
      return tx.banner.findMany({
        include: bannerWithProductInclude,
        orderBy: bannerOrderBy,
      })
    })

    return NextResponse.json(banners)
  } catch {
    return NextResponse.json({ error: 'Erro ao reordenar banners' }, { status: 400 })
  }
}
