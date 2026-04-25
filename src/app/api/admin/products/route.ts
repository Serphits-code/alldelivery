import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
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

  return NextResponse.json(products)
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      name,
      slug,
      description,
      price,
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

    const product = await prisma.product.create({
      data: {
        name,
        slug: slug || name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, ''),
        description: description || '',
        price: parseFloat(price),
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
