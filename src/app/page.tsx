import { prisma } from '@/lib/db'
import { PublicLayout } from '@/components/public/public-layout'
import { ProductGrid } from '@/components/public/product-grid'
import { CategoryFilter } from '@/components/public/category-filter'
import { DeliveryBanner } from '@/components/public/delivery-banner'
import { FeaturedCarousel } from '@/components/public/featured-carousel'
import { PromoBannerCarousel, type PublicBanner } from '@/components/public/promo-banner-carousel'
import { MostOrderedSection } from '@/components/public/most-ordered-section'
import { categoryOrderBy } from '@/lib/category-order'
import { bannerOrderBy, bannerWithProductInclude } from '@/lib/banner-order'
import { getMostOrderedProducts } from '@/lib/most-ordered'
import { isProductSoldOut } from '@/lib/product-availability'

export const dynamic = 'force-dynamic'

const SHOW_MOST_ORDERED = false

export default async function HomePage() {
  const [categories, productsRaw, deliveryOpen, bannersRaw] = await Promise.all([
    prisma.category.findMany({
      where: { active: true },
      orderBy: categoryOrderBy,
    }),
    prisma.product.findMany({
      include: {
        category: true,
        ingredients: { include: { ingredient: true } },
        flavors: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.setting.findUnique({
      where: { key: 'delivery_enabled' },
    }),
    prisma.banner.findMany({
      where: {
        active: true,
        OR: [
          { desktopImage: { not: null } },
          { mobileImage: { not: null } },
        ],
      },
      include: bannerWithProductInclude,
      orderBy: bannerOrderBy,
    }),
  ])

  const products = productsRaw.map(({ costPrice: _costPrice, ...rest }) => rest)
  const featuredProducts = products.filter((p) => p.featured && !isProductSoldOut(p))
  const mostOrderedProducts = SHOW_MOST_ORDERED
    ? await getMostOrderedProducts(products, 8)
    : []

  const banners: PublicBanner[] = bannersRaw
    .filter((b) => Boolean(b.desktopImage || b.mobileImage))
    .map((b) => {
      const canLink =
        Boolean(b.product) &&
        b.product!.category?.active !== false &&
        !isProductSoldOut(b.product!)

      return {
        id: b.id,
        title: b.title,
        desktopImage: b.desktopImage,
        mobileImage: b.mobileImage,
        targetHref: canLink ? `/cardapio/${b.product!.slug}` : null,
        targetProductName: canLink ? b.product!.name : null,
      }
    })

  return (
    <PublicLayout>
      <DeliveryBanner initialOpen={deliveryOpen?.value === 'true'} />
      <div className="max-w-7xl mx-auto px-4 py-6">
        {banners.length > 0 && <PromoBannerCarousel banners={banners} />}
        {mostOrderedProducts.length > 0 && (
          <MostOrderedSection products={mostOrderedProducts} />
        )}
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
