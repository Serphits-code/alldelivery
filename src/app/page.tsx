import { prisma } from '@/lib/db'
import { PublicLayout } from '@/components/public/public-layout'
import { ProductGrid } from '@/components/public/product-grid'
import { CategoryFilter } from '@/components/public/category-filter'
import { DeliveryBanner } from '@/components/public/delivery-banner'
import { FeaturedCarousel } from '@/components/public/featured-carousel'
import { categoryOrderBy } from '@/lib/category-order'
import { isProductSoldOut } from '@/lib/product-availability'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const categories = await prisma.category.findMany({
    where: { active: true },
    orderBy: categoryOrderBy,
  })

  const productsRaw = await prisma.product.findMany({
    include: {
      category: true,
      ingredients: { include: { ingredient: true } },
      flavors: true,
    },
    orderBy: { name: 'asc' },
  })
  const products = productsRaw.map(({ costPrice: _costPrice, ...rest }) => rest)

  const featuredProducts = products.filter((p) => p.featured && !isProductSoldOut(p))

  const deliveryOpen = await prisma.setting.findUnique({
    where: { key: 'delivery_enabled' },
  })

  return (
    <PublicLayout>
      <DeliveryBanner initialOpen={deliveryOpen?.value === 'true'} />
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Cardápio</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">Escolha seus itens favoritos</p>
        </div>
        {featuredProducts.length > 0 && (
          <FeaturedCarousel products={featuredProducts} />
        )}
        <CategoryFilter categories={categories} />
        <ProductGrid products={products} categories={categories} />
      </div>
    </PublicLayout>
  )
}
