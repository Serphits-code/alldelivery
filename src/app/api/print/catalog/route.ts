import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password')

  if (!password) {
    return NextResponse.json({ error: 'Senha obrigatória' }, { status: 400 })
  }

  const enabledSetting = await prisma.setting.findUnique({ where: { key: 'print_enabled' } })
  if (enabledSetting?.value !== 'true') {
    return NextResponse.json({ error: 'Impressão não está habilitada' }, { status: 403 })
  }

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  if (!passwordSetting?.value || passwordSetting.value !== password) {
    return NextResponse.json({ error: 'Senha inválida' }, { status: 401 })
  }

  const storeNameSetting = await prisma.setting.findUnique({ where: { key: 'store_name' } })

  // Fetch categories, products, extras, complements, comandas, deliveryZones
  const [categories, products, comandas, deliveryZones] = await Promise.all([
    prisma.category.findMany({
      where: { active: true },
      orderBy: { order: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        order: true,
      },
    }),
    prisma.product.findMany({
      where: { active: true },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        flavors: { where: { active: true } },
        extras: {
          include: { extra: { select: { id: true, name: true, price: true } } },
        },
        complements: {
          include: { complement: { select: { id: true, name: true, active: true } } },
        },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.comanda.findMany({
      where: { active: true },
      orderBy: { number: 'asc' },
      select: {
        id: true,
        number: true,
        status: true,
        responsibleName: true,
      },
    }),
    prisma.deliveryZone.findMany({
      where: { active: true },
      orderBy: { priority: 'desc' },
      select: {
        id: true,
        name: true,
        fee: true,
        color: true,
        priority: true,
      },
    }),
  ])

  return NextResponse.json({
    ok: true,
    storeName: storeNameSetting?.value || process.env.NEXT_PUBLIC_APP_NAME || 'AllDelivery',
    categories,
    products: products.map(({ costPrice: _costPrice, ...rest }) => rest),
    comandas,
    deliveryZones,
  })
}
