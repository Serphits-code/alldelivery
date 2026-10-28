import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'
import {
  getActiveCashierSession,
  openCashierSession,
  closeCashierSession,
  addCashierTransaction,
} from '@/lib/cashier'

async function verifyAuth(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')
  if (!password) return false

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  return passwordSetting?.value === password
}

export async function GET(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const [deliverySetting, houseSetting, activeData, reasons] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'delivery_enabled' } }),
    prisma.setting.findUnique({ where: { key: 'house_enabled' } }),
    getActiveCashierSession(),
    prisma.cashierReason.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { title: 'asc' }] }),
  ])

  return NextResponse.json({
    ok: true,
    isOpen: activeData.isOpen,
    session: activeData.session,
    currentCashBalance: activeData.currentCashBalance,
    totalInflows: activeData.totalInflows,
    totalOutflows: activeData.totalOutflows,
    cashSales: activeData.cashSales,
    pixSales: activeData.pixSales || 0,
    debitSales: activeData.debitSales || 0,
    creditSales: activeData.creditSales || 0,
    cardSales: activeData.cardSales || 0,
    totalSales: activeData.totalSales || 0,
    initialAmount: activeData.initialAmount || 0,
    operatorName: activeData.operatorName || null,
    operatorId: activeData.operatorId || null,
    reasons,
    deliveryEnabled: deliverySetting?.value !== 'false',
    houseEnabled: houseSetting ? houseSetting.value === 'true' : true,
  })
}

export async function POST(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const { action = 'close-cashier', houseEnabled, deliveryEnabled } = body

  if (action === 'toggle-house') {
    const enabled = Boolean(houseEnabled)
    await prisma.setting.upsert({
      where: { key: 'house_enabled' },
      update: { value: String(enabled) },
      create: { key: 'house_enabled', value: String(enabled) },
    })
    printSSEBus.publish({ type: 'house_status_changed', enabled })
    return NextResponse.json({ ok: true, houseEnabled: enabled })
  }

  if (action === 'toggle-delivery') {
    const enabled = Boolean(deliveryEnabled)
    await prisma.setting.upsert({
      where: { key: 'delivery_enabled' },
      update: { value: String(enabled) },
      create: { key: 'delivery_enabled', value: String(enabled) },
    })
    printSSEBus.publish({ type: 'delivery_status_changed', enabled })
    return NextResponse.json({ ok: true, deliveryEnabled: enabled })
  }

  if (action === 'open-cashier') {
    const { operatorId, operatorName, initialAmount, password } = body
    if (!operatorName) {
      return NextResponse.json({ error: 'Nome do operador é obrigatório para abrir o caixa' }, { status: 400 })
    }
    const result = await openCashierSession({
      operatorId,
      operatorName,
      initialAmount: Number(initialAmount) || 0,
      password,
    })
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }
    return NextResponse.json(result)
  }

  if (action === 'transaction') {
    const { type, amount, reason, description, operatorId, operatorName, cashierSessionId } = body
    if (!type || !amount || !reason) {
      return NextResponse.json({ error: 'Dados da movimentação incompletos' }, { status: 400 })
    }
    const result = await addCashierTransaction({
      cashierSessionId,
      type,
      amount: Number(amount),
      reason,
      description,
      operatorId,
      operatorName: operatorName || 'Operador',
    })
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }
    return NextResponse.json(result)
  }

  // Default: close cashier
  const { finalAmount, notes, operatorName, sessionId } = body
  const result = await closeCashierSession({
    sessionId,
    finalAmount: finalAmount != null ? Number(finalAmount) : null,
    notes,
    operatorName,
  })

  return NextResponse.json({
    ok: true,
    closedAt: result.closedAt,
    session: result.session,
    snapshot: result.snapshot,
  })
}
