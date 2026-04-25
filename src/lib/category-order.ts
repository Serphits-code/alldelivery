import { Prisma, PrismaClient } from '@prisma/client'

export const categoryOrderBy = [
  { order: 'asc' },
  { createdAt: 'asc' },
] satisfies Prisma.CategoryOrderByWithRelationInput[]

type CategoryOrderClient = PrismaClient | Prisma.TransactionClient

export function getNormalizedCategoryOrder(order: unknown, maxIndex: number): number {
  const parsed =
    typeof order === 'number'
      ? Math.trunc(order)
      : Number.parseInt(String(order ?? ''), 10)

  if (!Number.isFinite(parsed)) return maxIndex

  return Math.min(Math.max(parsed, 0), maxIndex)
}

export async function getCategoryIdsInOrder(db: CategoryOrderClient): Promise<string[]> {
  const categories = await db.category.findMany({
    select: { id: true },
    orderBy: categoryOrderBy,
  })

  return categories.map((category) => category.id)
}

export async function syncCategoryOrder(db: CategoryOrderClient, orderedIds: string[]): Promise<void> {
  for (const [index, id] of orderedIds.entries()) {
    await db.category.update({
      where: { id },
      data: { order: index },
    })
  }
}

export function slugifyCategoryName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^\w-]/g, '')
}