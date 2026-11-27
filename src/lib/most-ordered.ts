import { prisma } from '@/lib/db'
import { isProductSoldOut } from '@/lib/product-availability'

export interface OrderableProductLike {
  id: string
  active: boolean
  type: 'simples' | 'variavel'
  category?: { active?: boolean | null } | null
  flavors?: Array<{ active?: boolean | null }> | null
}

export async function getMostOrderedProducts<T extends OrderableProductLike>(
  products: T[],
  limit = 8
): Promise<Array<T & { totalOrdered: number }>> {
  const grouped = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: {
      order: {
        status: { not: 'cancelado' },
      },
    },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: 100,
  })

  if (grouped.length === 0) return []

  const productById = new Map(products.map((product) => [product.id, product]))
  const results: Array<T & { totalOrdered: number }> = []

  for (const entry of grouped) {
    const totalOrdered = entry._sum.quantity ?? 0
    if (totalOrdered <= 0) continue

    const product = productById.get(entry.productId)
    if (!product) continue
    if (product.category?.active === false) continue
    if (isProductSoldOut(product)) continue

    results.push({ ...product, totalOrdered })
    if (results.length >= limit) break
  }

  return results
}
