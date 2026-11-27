import { Prisma, PrismaClient } from '@prisma/client'

export const bannerOrderBy = [
  { order: 'asc' },
  { createdAt: 'asc' },
] satisfies Prisma.BannerOrderByWithRelationInput[]

export const bannerWithProductInclude = {
  product: {
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      image: true,
      active: true,
      type: true,
      category: { select: { id: true, name: true, active: true } },
      flavors: { select: { id: true, name: true, price: true, active: true } },
    },
  },
} satisfies Prisma.BannerInclude

type BannerOrderClient = PrismaClient | Prisma.TransactionClient

export function getNormalizedBannerOrder(order: unknown, maxIndex: number): number {
  const parsed =
    typeof order === 'number'
      ? Math.trunc(order)
      : Number.parseInt(String(order ?? ''), 10)

  if (!Number.isFinite(parsed)) return maxIndex

  return Math.min(Math.max(parsed, 0), maxIndex)
}

export async function getBannerIdsInOrder(db: BannerOrderClient): Promise<string[]> {
  const banners = await db.banner.findMany({
    select: { id: true },
    orderBy: bannerOrderBy,
  })

  return banners.map((banner) => banner.id)
}

export async function syncBannerOrder(db: BannerOrderClient, orderedIds: string[]): Promise<void> {
  for (const [index, id] of orderedIds.entries()) {
    await db.banner.update({
      where: { id },
      data: { order: index },
    })
  }
}

export function normalizeOptionalText(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export async function validateBannerProductId(
  db: BannerOrderClient,
  productId: string | null | undefined
): Promise<boolean> {
  if (!productId) return true
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true },
  })
  return Boolean(product)
}
