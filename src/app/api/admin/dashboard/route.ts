import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getLocalDatePeriod, getLocalDateRange } from '@/lib/date-utils'
import { roundMoney } from '@/lib/utils'

function minutesBetween(start?: Date | null, end?: Date | null) {
  if (!start || !end) return null
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000))
}

function averageMinutes(values: Array<number | null>) {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value))
  if (valid.length === 0) return null
  return Math.round(valid.reduce((sum, value) => sum + value, 0) / valid.length)
}

function normalizeIngredientKey(name: string) {
  return name.trim().toLocaleLowerCase('pt-BR')
}

function parseIngredientSnapshot(value?: string | null) {
  if (!value) return []

  try {
    const parsed = JSON.parse(value)
    if (!Array.isArray(parsed)) return []

    return parsed.filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

const weekdayOrder = [1, 2, 3, 4, 5, 6, 0] as const
const weekdayLabels: Record<number, string> = {
  0: 'Domingo',
  1: 'Segunda',
  2: 'Terça',
  3: 'Quarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Sábado',
}

function countWeekdayOccurrences(start: Date, end: Date) {
  const counts = Array.from({ length: 7 }, () => 0)
  const cursor = new Date(start)
  cursor.setHours(0, 0, 0, 0)
  const last = new Date(end)
  last.setHours(0, 0, 0, 0)

  while (cursor <= last) {
    counts[cursor.getDay()] += 1
    cursor.setDate(cursor.getDate() + 1)
  }

  return counts
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const start = searchParams.get('start')
  const end = searchParams.get('end')
  const weekdayParam = searchParams.get('weekday')
  const weekdayNumber = weekdayParam && /^\d+$/.test(weekdayParam) ? Number(weekdayParam) : null
  const selectedWeekday = weekdayNumber !== null && weekdayNumber >= 0 && weekdayNumber <= 6 ? weekdayNumber : null

  const periodWhere: Prisma.OrderWhereInput = {}
  let periodStart: Date
  let periodEnd: Date

  if (start && end) {
    const range = getLocalDatePeriod(start, end)
    periodStart = range.start
    periodEnd = range.end
    periodWhere.createdAt = {
      gte: periodStart,
      lte: periodEnd,
    }
  } else if (searchParams.get('from') && searchParams.get('to')) {
    const from = searchParams.get('from')!
    const to = searchParams.get('to')!
    const range = getLocalDatePeriod(from, to)
    periodStart = range.start
    periodEnd = range.end
    periodWhere.createdAt = {
      gte: periodStart,
      lte: periodEnd,
    }
  } else {
    // Default: today
    const range = getLocalDateRange()
    periodStart = range.start
    periodEnd = range.end
    periodWhere.createdAt = { gte: periodStart, lte: periodEnd }
  }

  const salesWhere: Prisma.OrderWhereInput = { ...periodWhere, status: { not: 'cancelado' } }

  const [orders, topProducts, itemsAggregate, orderItemsWithIngredients] = await Promise.all([
    prisma.order.findMany({
      where: periodWhere,
      select: {
        id: true,
        status: true,
        type: true,
        paymentMethod: true,
        observations: true,
        total: true,
        deliveryFee: true,
        createdAt: true,
        preparedAt: true,
        sentAt: true,
        readyForPickupAt: true,
        deliveredAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.orderItem.groupBy({
      by: ['productId'],
      _sum: { quantity: true, totalPrice: true },
      where: { order: salesWhere },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 6,
    }),
    prisma.orderItem.aggregate({
      where: { order: salesWhere },
      _sum: { quantity: true },
    }),
    prisma.orderItem.findMany({
      where: { order: salesWhere },
      select: {
        quantity: true,
        ingredientsSnapshot: true,
        product: {
          select: {
            ingredients: {
              select: {
                ingredient: {
                  select: { name: true },
                },
              },
            },
          },
        },
        extras: {
          select: {
            quantity: true,
            nameSnapshot: true,
            extra: {
              select: { name: true },
            },
          },
        },
      },
    }),
  ])

  const billableOrders = orders.filter((order) => order.status !== 'cancelado')
  const totalSales = roundMoney(billableOrders.reduce((s, o) => s + roundMoney(o.total), 0))
  const totalOrders = billableOrders.length
  const avgTicket = totalOrders > 0 ? roundMoney(totalSales / totalOrders) : 0
  const now = new Date()

  const statusCounts = orders.reduce<Record<string, number>>((acc, order) => {
    acc[order.status] = (acc[order.status] || 0) + 1
    return acc
  }, {})

  const typeBreakdown = billableOrders.reduce<Record<string, { count: number; revenue: number }>>((acc, order) => {
    acc[order.type] = acc[order.type] || { count: 0, revenue: 0 }
    acc[order.type].count += 1
    acc[order.type].revenue = roundMoney(acc[order.type].revenue + roundMoney(order.total))
    return acc
  }, {})

  const paymentBreakdown: Record<string, { count: number; revenue: number }> = {}

  for (const o of billableOrders) {
    const orderTotal = roundMoney(o.total)
    let parsed = false

    if (o.observations && o.observations.includes('Baixa Múltipla:')) {
      const matchSection = o.observations.split('Baixa Múltipla:')[1]
      const regex = /R\$\s*([\d.,]+)\s*\[([^\]]+)\]/g
      let mMatch
      const slices: Array<{ amount: number; method: string }> = []

      while ((mMatch = regex.exec(matchSection)) !== null) {
        const rawAmt = mMatch[1].replace(',', '.')
        const amount = roundMoney(parseFloat(rawAmt) || 0)
        const rawMethod = mMatch[2].toLowerCase()
        let normMethod = 'dinheiro'
        if (rawMethod.includes('pix')) normMethod = 'pix'
        else if (rawMethod.includes('crédito') || rawMethod.includes('credito')) normMethod = 'cartao_credito'
        else if (rawMethod.includes('débito') || rawMethod.includes('debito')) normMethod = 'cartao_debito'
        else if (rawMethod.includes('dinheiro')) normMethod = 'dinheiro'

        slices.push({ amount, method: normMethod })
      }

      const slicesSum = roundMoney(slices.reduce((s, sl) => s + sl.amount, 0))
      if (slices.length > 0 && slicesSum > 0) {
        const diff = roundMoney(orderTotal - slicesSum)
        if (Math.abs(diff) <= 0.05 && diff !== 0) {
          slices[slices.length - 1].amount = roundMoney(slices[slices.length - 1].amount + diff)
        }

        for (const sl of slices) {
          if (!paymentBreakdown[sl.method]) paymentBreakdown[sl.method] = { count: 0, revenue: 0 }
          paymentBreakdown[sl.method].count += 1
          paymentBreakdown[sl.method].revenue = roundMoney(paymentBreakdown[sl.method].revenue + sl.amount)
        }
        parsed = true
      }
    }

    if (!parsed) {
      const m = o.paymentMethod || 'dinheiro'
      if (!paymentBreakdown[m]) paymentBreakdown[m] = { count: 0, revenue: 0 }
      paymentBreakdown[m].count += 1
      paymentBreakdown[m].revenue = roundMoney(paymentBreakdown[m].revenue + orderTotal)
    }
  }

  const weekdayOccurrences = countWeekdayOccurrences(periodStart, periodEnd)
  const weekdayTotals = Array.from({ length: 7 }, (_, weekday) => ({ weekday, totalOrders: 0, totalRevenue: 0 }))

  billableOrders.forEach((order) => {
    const current = weekdayTotals[order.createdAt.getDay()]
    current.totalOrders += 1
    current.totalRevenue = roundMoney(current.totalRevenue + roundMoney(order.total))
  })

  const weekdaySales = weekdayOrder.map((weekday) => {
    const totals = weekdayTotals[weekday]
    const occurrences = weekdayOccurrences[weekday]
    return {
      weekday,
      label: weekdayLabels[weekday],
      occurrences,
      totalOrders: totals.totalOrders,
      totalRevenue: totals.totalRevenue,
      averageOrders: occurrences > 0 ? totals.totalOrders / occurrences : 0,
      averageRevenue: occurrences > 0 ? totals.totalRevenue / occurrences : 0,
    }
  })

  const hourlyOrders = selectedWeekday !== null
    ? billableOrders.filter((order) => order.createdAt.getDay() === selectedWeekday)
    : billableOrders
  const hourlyDivisor = selectedWeekday !== null ? Math.max(1, weekdayOccurrences[selectedWeekday]) : 1

  const hourlySales = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, revenue: 0 }))
  hourlyOrders.forEach((order) => {
    const hour = order.createdAt.getHours()
    hourlySales[hour].orders += 1
    hourlySales[hour].revenue += order.total
  })

  if (selectedWeekday !== null) {
    hourlySales.forEach((item) => {
      item.orders = item.orders / hourlyDivisor
      item.revenue = item.revenue / hourlyDivisor
    })
  }

  const averageStatusTimes = {
    novo: averageMinutes(orders.map((order) => minutesBetween(order.createdAt, order.preparedAt || (order.status === 'novo' ? now : null)))),
    em_preparo: averageMinutes(orders.map((order) => minutesBetween(
      order.preparedAt,
      order.readyForPickupAt || order.sentAt || order.deliveredAt || (order.status === 'em_preparo' ? now : null)
    ))),
    em_rota: averageMinutes(orders.map((order) => minutesBetween(order.sentAt, order.deliveredAt || (order.status === 'em_rota' ? now : null)))),
    pronto_retirada: averageMinutes(orders.map((order) => minutesBetween(order.readyForPickupAt, order.status === 'pronto_retirada' ? now : null))),
    total_delivery: averageMinutes(orders
      .filter((order) => order.type === 'delivery')
      .map((order) => minutesBetween(order.createdAt, order.deliveredAt))),
    ate_balcao: averageMinutes(orders
      .filter((order) => order.type === 'retirada')
      .map((order) => minutesBetween(order.createdAt, order.readyForPickupAt))),
  }

  const ingredientUsageMap = new Map<string, { name: string; totalUsed: number; baseUses: number; extraUses: number }>()

  for (const item of orderItemsWithIngredients) {
    const ingredientNames = parseIngredientSnapshot(item.ingredientsSnapshot)
    const baseIngredients = ingredientNames.length > 0
      ? ingredientNames
      : item.product.ingredients.map((productIngredient) => productIngredient.ingredient.name)

    for (const name of baseIngredients) {
      const key = normalizeIngredientKey(name)
      const current = ingredientUsageMap.get(key) || { name, totalUsed: 0, baseUses: 0, extraUses: 0 }
      current.totalUsed += item.quantity
      current.baseUses += item.quantity
      ingredientUsageMap.set(key, current)
    }

    for (const selectedExtra of item.extras) {
      const name = selectedExtra.nameSnapshot?.trim() || selectedExtra.extra.name
      const key = normalizeIngredientKey(name)
      const extraUnits = item.quantity * selectedExtra.quantity
      const current = ingredientUsageMap.get(key) || { name, totalUsed: 0, baseUses: 0, extraUses: 0 }
      current.totalUsed += extraUnits
      current.extraUses += extraUnits
      ingredientUsageMap.set(key, current)
    }
  }

  const ingredientFavorites = Array.from(ingredientUsageMap.values())
    .sort((left, right) => right.totalUsed - left.totalUsed || left.name.localeCompare(right.name, 'pt-BR'))
    .slice(0, 8)

  const totalIngredientUses = Array.from(ingredientUsageMap.values())
    .reduce((sum, item) => sum + item.totalUsed, 0)

  // Get product names + revenue for top-selling products
  const productIds = topProducts.map((p) => p.productId)
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, price: true },
  })

  const topProductsList = topProducts.map((tp) => {
    const prod = products.find((p) => p.id === tp.productId)
    const qty = tp._sum.quantity || 0
    return {
      name: prod?.name || 'Desconhecido',
      totalSold: qty,
      revenue: tp._sum.totalPrice != null ? roundMoney(tp._sum.totalPrice) : roundMoney(qty * (prod?.price || 0)),
    }
  })

  return NextResponse.json({
    kpis: {
      totalSales: totalSales,
      orderCount: totalOrders,
      averageTicket: avgTicket,
      itemsSold: itemsAggregate._sum.quantity || 0,
      deliveryFees: billableOrders.reduce((sum, order) => sum + order.deliveryFee, 0),
      activeOrders: orders.filter((order) => ['novo', 'em_preparo', 'em_rota'].includes(order.status)).length,
      canceledOrders: orders.filter((order) => order.status === 'cancelado').length,
      cancellationRate: orders.length > 0 ? (orders.filter((order) => order.status === 'cancelado').length / orders.length) * 100 : 0,
    },
    topProducts: topProductsList,
    ingredientFavorites,
    totalIngredientUses,
    statusCounts,
    typeBreakdown,
    paymentBreakdown,
    weekdaySales,
    hourlySales,
    selectedWeekday,
    averageStatusTimes,
  })
}
