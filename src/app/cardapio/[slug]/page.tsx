import { prisma } from '@/lib/db'
import { notFound } from 'next/navigation'
import { PublicLayout } from '@/components/public/public-layout'
import { ProductDetail } from '@/components/public/product-detail'
import { SimilarProducts } from '@/components/public/similar-products'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string }>
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params

  const product = await prisma.product.findUnique({
    where: { slug },
    include: {
      category: true,
      ingredients: { include: { ingredient: true } },
      extras: {
        where: { extra: { active: true } },
        include: { extra: true },
      },
      complements: {
        where: { complement: { active: true } },
        include: { complement: true },
      },
      flavors: true,
    },
  })

  if (!product) notFound()

  // Similar products: same category, excluding current
  const similar = await prisma.product.findMany({
    where: {
      active: true,
      categoryId: product.categoryId,
      id: { not: product.id },
    },
    include: { category: true },
    take: 4,
    orderBy: { salesCount: 'desc' },
  })

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-4 py-6">
        <ProductDetail product={product} />
        {similar.length > 0 && <SimilarProducts products={similar} />}
      </div>
    </PublicLayout>
  )
}
