import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import {
  bannerWithProductInclude,
  getBannerIdsInOrder,
  getNormalizedBannerOrder,
  normalizeOptionalText,
  syncBannerOrder,
  validateBannerProductId,
} from '@/lib/banner-order'

async function updateBanner(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await req.json()

    const providedTitle = normalizeOptionalText(body?.title)
    const providedDesktopImage = normalizeOptionalText(body?.desktopImage)
    const providedMobileImage = normalizeOptionalText(body?.mobileImage)
    const providedProductId = normalizeOptionalText(body?.productId)
    const providedActive = typeof body?.active === 'boolean' ? body.active : undefined

    if (providedProductId !== undefined && !(await validateBannerProductId(prisma, providedProductId))) {
      return NextResponse.json({ error: 'Produto selecionado não encontrado' }, { status: 400 })
    }

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.banner.findUnique({ where: { id } })
      if (!current) return { status: 'not_found' as const }

      const nextDesktopImage =
        providedDesktopImage !== undefined ? providedDesktopImage : current.desktopImage
      const nextMobileImage =
        providedMobileImage !== undefined ? providedMobileImage : current.mobileImage

      if (!nextDesktopImage && !nextMobileImage) {
        return { status: 'missing_images' as const }
      }

      const currentOrderIds = await getBannerIdsInOrder(tx)
      const currentIndex = currentOrderIds.indexOf(id)
      const orderedIds = currentOrderIds.filter((bannerId) => bannerId !== id)
      const targetOrder =
        body?.order === undefined
          ? currentIndex
          : getNormalizedBannerOrder(body.order, orderedIds.length)

      await tx.banner.update({
        where: { id },
        data: {
          title: providedTitle !== undefined ? providedTitle : current.title,
          desktopImage: nextDesktopImage,
          mobileImage: nextMobileImage,
          productId: providedProductId !== undefined ? providedProductId : current.productId,
          active: providedActive ?? current.active,
        },
      })

      if (body?.order !== undefined) {
        orderedIds.splice(targetOrder, 0, id)
        await syncBannerOrder(tx, orderedIds)
      }

      const updated = await tx.banner.findUnique({
        where: { id },
        include: bannerWithProductInclude,
      })

      return { status: 'ok' as const, banner: updated }
    })

    if (result.status === 'not_found') {
      return NextResponse.json({ error: 'Banner não encontrado' }, { status: 404 })
    }

    if (result.status === 'missing_images') {
      return NextResponse.json(
        { error: 'Envie ao menos uma imagem (Desktop 16:9 ou Celular 1:1)' },
        { status: 400 }
      )
    }

    return NextResponse.json(result.banner)
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar banner' }, { status: 400 })
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return updateBanner(req, { params })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return updateBanner(req, { params })
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    const deleted = await prisma.$transaction(async (tx) => {
      const existing = await tx.banner.findUnique({ where: { id }, select: { id: true } })
      if (!existing) return false

      await tx.banner.delete({ where: { id } })
      const orderedIds = await getBannerIdsInOrder(tx)
      await syncBannerOrder(tx, orderedIds)
      return true
    })

    if (!deleted) {
      return NextResponse.json({ error: 'Banner não encontrado' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Erro ao excluir banner' }, { status: 400 })
  }
}
