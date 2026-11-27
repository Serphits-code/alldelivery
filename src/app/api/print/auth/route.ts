import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest) {
  const { password } = await req.json()

  if (!password || typeof password !== 'string') {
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

  const categories = await prisma.category.findMany({
    where: { active: true },
    orderBy: { order: 'asc' },
    select: { id: true, name: true, slug: true },
  })

  return NextResponse.json({
    ok: true,
    storeName: storeNameSetting?.value || process.env.NEXT_PUBLIC_APP_NAME || 'AllDelivery',
    categories,
    columns: [
      { key: 'novo', label: 'Novos Pedidos' },
      { key: 'em_preparo', label: 'Em Preparo' },
      { key: 'em_rota', label: 'Em Rota' },
      { key: 'pronto_retirada', label: 'Balcão' },
      { key: 'entregue', label: 'Entregues' },
    ],
  })
}
