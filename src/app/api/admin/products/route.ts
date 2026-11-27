import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { parseOptionalCost } from '@/lib/utils'

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'

  const { searchParams } = new URL(req.url)
  const active = searchParams.get('active')

  const where: Record<string, unknown> = {}
  if (active === 'true') where.active = true

  const products = await prisma.product.findMany({
    where,
    include: {
      category: { select: { id: true, name: true } },
      ingredients: { include: { ingredient: true } },
      extras: { include: { extra: true } },
      complements: { include: { complement: true } },
      flavors: true,
    },
    orderBy: { name: 'asc' },
  })

  if (!isAdmin) {
    return NextResponse.json(
      products.map(({ costPrice: _costPrice, ...rest }) => ({
        ...rest,
        extras: rest.extras.map((pe) => {
          const { costPrice: _eCost, ...safeExtra } = pe.extra
          return { ...pe, extra: safeExtra }
        }),
      }))
    )
  }

  return NextResponse.json(products)
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'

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

    const parsedCostPrice = isAdmin && costPrice !== undefined ? parseOptionalCost(costPrice) : undefined

    const product = await prisma.product.create({
      data: {
        name,
        slug: slug || name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, ''),
        description: description || '',
        price: parseFloat(price),
        ...(parsedCostPrice !== undefined ? { costPrice: parsedCostPrice } : {}),
        image: image || null,
        categoryId,
        active: active ?? true,
        featured: featured ?? false,
        hasExtras: hasExtras ?? false,
        type: type ?? 'simples',
        maxFlavors: maxFlavors ?? 1,
        ingredients: ingredientIds?.length
          ? { create: ingredientIds.map((id: string) => ({ ingredientId: id })) }
          : undefined,
        extras: extraIds?.length
          ? { create: extraIds.map((id: string) => ({ extraId: id })) }
          : undefined,
        complements: complementIds?.length
          ? { create: complementIds.map((id: string) => ({ complementId: id })) }
          : undefined,
        flavors: flavors?.length
          ? {
              create: flavors.map((f: { name: string; price?: number; active?: boolean }) => ({
                name: f.name,
                price: f.price ?? null,
                active: f.active ?? true,
              })),
            }
          : undefined,
      },
    })

    return NextResponse.json(product, { status: 201 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao criar produto'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
