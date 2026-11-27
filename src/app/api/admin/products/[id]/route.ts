import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { parseOptionalCost } from '@/lib/utils'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions)
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'
  const { id } = await params

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: true,
      ingredients: { include: { ingredient: true } },
      extras: { include: { extra: true } },
      complements: { include: { complement: true } },
      flavors: true,
    },
  })

  if (!product) return NextResponse.json({ error: 'Não encontrado' }, { status: 404 })
  if (!isAdmin) {
    const { costPrice: _costPrice, ...rest } = product
    return NextResponse.json({
      ...rest,
      extras: rest.extras.map((pe) => {
        const { costPrice: _eCost, ...safeExtra } = pe.extra
        return { ...pe, extra: safeExtra }
      }),
    })
  }
  return NextResponse.json(product)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions)
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'
  const { id } = await params
  const body = await req.json()

  const {
    name,
    slug,
    description,
    price,
    costPrice,
    image,
    categoryId,
    active,
    featured,
    hasExtras,
    type,
    maxFlavors,
    flavors,
    ingredientIds,
    extraIds,
    complementIds,
  } = body

  const data: Record<string, unknown> = {}
  if (name !== undefined) data.name = name
  if (slug !== undefined) data.slug = slug
  if (description !== undefined) data.description = description
  if (price !== undefined) data.price = parseFloat(price)
  if (isAdmin && costPrice !== undefined) data.costPrice = parseOptionalCost(costPrice)
  if (image !== undefined) data.image = image
  if (categoryId !== undefined) data.categoryId = categoryId
  if (active !== undefined) data.active = active
  if (featured !== undefined) data.featured = featured
  if (hasExtras !== undefined) data.hasExtras = hasExtras
  if (type !== undefined) data.type = type
  if (maxFlavors !== undefined) data.maxFlavors = maxFlavors

  const product = await prisma.product.update({ where: { id }, data })

  // Update ingredients
  if (ingredientIds !== undefined) {
    await prisma.productIngredient.deleteMany({ where: { productId: id } })
    if (ingredientIds.length > 0) {
      await prisma.productIngredient.createMany({
        data: ingredientIds.map((ingredientId: string) => ({ productId: id, ingredientId })),
      })
    }
  }

  // Update extras
  if (extraIds !== undefined) {
    await prisma.productExtra.deleteMany({ where: { productId: id } })
    if (extraIds.length > 0) {
      await prisma.productExtra.createMany({
        data: extraIds.map((extraId: string) => ({ productId: id, extraId })),
      })
    }
  }

  // Update complements
  if (complementIds !== undefined) {
    await prisma.productComplement.deleteMany({ where: { productId: id } })
    if (complementIds.length > 0) {
      await prisma.productComplement.createMany({
        data: complementIds.map((complementId: string) => ({ productId: id, complementId })),
      })
    }
  }

  // Update flavors
  if (flavors !== undefined) {
    await prisma.productFlavor.deleteMany({ where: { productId: id } })
    if (flavors.length > 0) {
      await prisma.productFlavor.createMany({
        data: flavors.map((f: { name: string; price?: number; active?: boolean }) => ({
          productId: id,
          name: f.name,
          price: f.price ?? null,
          active: f.active ?? true,
        })),
      })
    }
  }

  return NextResponse.json(product)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await prisma.productIngredient.deleteMany({ where: { productId: id } })
  await prisma.productExtra.deleteMany({ where: { productId: id } })
  await prisma.productComplement.deleteMany({ where: { productId: id } })
  await prisma.productFlavor.deleteMany({ where: { productId: id } })
  await prisma.product.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
