import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { BRAZIL_TIMEZONE, getLocalDatePeriod, getLocalDateString } from '@/lib/date-utils'
import { categoryOrderBy } from '@/lib/category-order'
import { parsePaymentBreakdownForOrders } from '@/lib/cashier'
import { roundMoney } from '@/lib/utils'

export type ReportChannelFilter = 'all' | 'local' | 'retirada' | 'delivery'
export type MenuQuadrant = 'estrela' | 'burro_carga' | 'quebra_cabeca' | 'abacaxi' | 'sem_cmv'

export interface ProductReportRow {
  id: string
  name: string
  categoryId: string
  categoryName: string
  active: boolean
  currentPrice: number
  costPrice: number | null
  hasCost: boolean
  units: number
  baseRevenue: number
  extrasRevenue: number
  totalRevenue: number
  avgSellingPrice: number
  cmvTotal: number
  coveredRevenue: number
  grossProfit: number
  unitProfit: number | null
  marginPct: number | null
  cmvPct: number | null
  markup: number | null
  abcClass: 'A' | 'B' | 'C' | '—'
  shareRevenuePct: number
  shareUnitsPct: number
  daysSold: number
  byChannel: {
    local: { units: number; revenue: number }
    retirada: { units: number; revenue: number }
    delivery: { units: number; revenue: number }
  }
}

export interface ExtraReportRow {
  id: string
  name: string
  price: number
  costPrice: number | null
  units: number
  revenue: number
  cmvTotal: number
  grossProfit: number | null
  marginPct: number | null
}

export interface MenuEngineeringItem {
  id: string
  name: string
  price: number
  costPrice: number | null
  units: number
  popularityPct: number
  unitProfit: number | null
  totalProfit: number
  revenue: number
  marginPct: number | null
  cmvPct: number | null
  quadrant: MenuQuadrant
}

export interface MenuEngineeringCategory {
  categoryId: string
  categoryName: string
  totalUnits: number
  popThresholdPct: number
  avgUnitProfit: number
  counts: Record<MenuQuadrant, number>
  items: MenuEngineeringItem[]
}

export interface DailySeriesPoint {
  date: string
  label: string
  orders: number
  productRevenue: number
  deliveryFees: number
  totalRevenue: number
  cmvTotal: number
  coveredRevenue: number
  grossProfit: number
  avgTicket: number
}

export interface ReportsResponse {
  meta: {
    from: string
    to: string
    prevFrom: string
    prevTo: string
    channel: ReportChannelFilter
    operatingDaysCount: number
    debitFeePct: number
    creditFeePct: number
    earliestOrderDate: string | null
    categories: Array<{ id: string; name: string }>
  }
  overview: {
    kpis: {
      totalSales: number
      prevTotalSales: number
      productRevenue: number
      prevProductRevenue: number
      deliveryFees: number
      prevDeliveryFees: number
      orderCount: number
      prevOrderCount: number
      itemsSold: number
      prevItemsSold: number
      avgTicket: number
      prevAvgTicket: number
      avgItemsPerOrder: number
      cmvTotal: number
      prevCmvTotal: number
      coveredRevenue: number
      cmvCoveragePct: number
      grossProfitOnCovered: number
      prevGrossProfitOnCovered: number
      grossMarginPct: number
      cmvPct: number
      grossBalanceAll: number
      canceledCount: number
      canceledRevenue: number
      cancellationRate: number
    }
    dre: {
      grossProductRevenue: number
      deliveryFees: number
      grossTotalRevenue: number
      cmvProducts: number
      cmvExtras: number
      cmvTotal: number
      cmvCoveragePct: number
      grossProfit: number
      grossProfitOnCovered: number
      debitRevenue: number
      debitFeePct: number
      debitFeeAmount: number
      creditRevenue: number
      creditFeePct: number
      creditFeeAmount: number
      totalCardFees: number
      cashierExpenses: number
      cashierSangrias: number
      cashierInflows: number
      expensesByReason: Array<{ reason: string; amount: number; count: number; isOperational: boolean }>
      estimatedNetResult: number
      estimatedNetMarginPct: number
    }
    paymentBreakdown: Record<string, { count: number; revenue: number; pct: number }>
    channelBreakdown: Record<
      'local' | 'retirada' | 'delivery',
      {
        count: number
        revenue: number
        subtotal: number
        deliveryFees: number
        avgTicket: number
        pctOrders: number
        pctRevenue: number
        cmvTotal: number
        coveredRevenue: number
        grossProfitOnCovered: number
        grossMarginPct: number
      }
    >
    dailySeries: DailySeriesPoint[]
    categoryBreakdown: Array<{
      id: string
      name: string
      units: number
      revenue: number
      pctRevenue: number
      cmvTotal: number
      coveredRevenue: number
      grossProfitOnCovered: number
      marginPct: number | null
      cmvPct: number | null
      coveragePct: number
    }>
  }
  productsReport: {
    rows: ProductReportRow[]
    extrasRows: ExtraReportRow[]
    missingCmvSummary: {
      totalProducts: number
      withCmvCount: number
      withoutCmvCount: number
      uncoveredRevenue: number
      uncoveredUnits: number
      topMissing: ProductReportRow[]
    }
  }
  menuEngineering: {
    categories: MenuEngineeringCategory[]
  }
  channelsAndUpsell: {
    conversionByChannel: Record<
      'local' | 'retirada' | 'delivery' | 'ALL',
      {
        orders: number
        burgerOrders: number
        lancheOrders: number
        drinkAttachPct: number
        sweetAttachPct: number
        burgerDrinkPct: number
        burgerSweetPct: number
        burgerExtraPct: number
        batataBurgerPct: number
        multiItemPct: number
        avgItemsPerOrder: number
      }
    >
    hourly: Array<{
      hour: number
      orders: number
      revenue: number
      burgers: number
      lanches: number
      doces: number
      sucos: number
      refris: number
    }>
    weekdays: Array<{
      weekday: number
      label: string
      daysCount: number
      orders: number
      avgOrders: number
      revenue: number
      avgRevenue: number
      localOrders: number
      retiradaOrders: number
      deliveryOrders: number
    }>
    topPairs: Array<{ a: string; b: string; count: number; local: number; retirada: number; delivery: number }>
    topFlavors: Array<{
      productName: string
      totalUnits: number
      flavors: Array<{ name: string; units: number; pct: number; revenue: number }>
    }>
  }
  cashierAndTeam: {
    sessions: Array<{
      id: string
      sessionNumber: number
      status: string
      operatorName: string
      openedAt: string
      closedAt: string | null
      initialAmount: number
      finalAmount: number | null
      expectedCash: number
      difference: number | null
      cashSales: number
      pixSales: number
      cardSales: number
      totalSales: number
      totalInflows: number
      totalOutflows: number
      ordersCount: number
      notes: string | null
    }>
    transactionsByReason: Array<{ type: string; reason: string; count: number; total: number }>
    waiterRanking: Array<{
      name: string
      ordersCount: number
      revenue: number
      avgTicket: number
      extraRatePct: number
      drinkRatePct: number
      sweetRatePct: number
    }>
  }
}

const WEEKDAY_LABELS: Record<number, string> = {
  0: 'Domingo',
  1: 'Segunda',
  2: 'Terça',
  3: 'Quarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Sábado',
}

const NON_OPERATIONAL_OUTFLOW_REASONS = new Set([
  'Sangria de Segurança',
  'Troco de Moedas / Câmbio',
])

function getBrazilHourAndWeekday(date: Date): { hour: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BRAZIL_TIMEZONE,
    hour: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(date)

  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0')
  const hour = rawHour === 24 ? 0 : rawHour
  const wdStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun'
  const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  return { hour, weekday: wdMap[wdStr] ?? 0 }
}

function formatBrDateShort(yyyyMmDd: string): string {
  const [, m, d] = yyyyMmDd.split('-')
  return `${d}/${m}`
}

function isSemBaixaOrder(observations?: string | null): boolean {
  return Boolean(observations && observations.includes('Liberada sem baixa de pagamento'))
}

function isDrinkCategory(name: string): boolean {
  return ['Sucos & Vitaminas', 'Refrigerantes & Outras Bebidas', 'Outros'].includes(name)
}

function parseFeePct(value: string | undefined, fallback: number): number {
  if (!value) return fallback
  const n = Number(value.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 && n <= 100 ? roundMoney(n) : fallback
}

function pct(part: number, total: number): number {
  if (!total) return 0
  return roundMoney((part / total) * 100)
}

export async function generateFinancialReport(params: {
  from?: string | null
  to?: string | null
  period?: string | null
  channel?: string | null
}): Promise<ReportsResponse> {
  const todayStr = getLocalDateString()
  const earliestOrder = await prisma.order.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true },
  })
  const earliestOrderDate = earliestOrder ? getLocalDateString(earliestOrder.createdAt) : null

  let fromStr: string
  let toStr: string

  if (params.period === 'all') {
    fromStr = earliestOrderDate || todayStr
    toStr = todayStr
  } else if (params.from && params.to) {
    fromStr = params.from
    toStr = params.to
  } else {
    const d = new Date()
    d.setDate(d.getDate() - 29)
    fromStr = getLocalDateString(d)
    toStr = todayStr
  }

  const { start: periodStart, end: periodEnd, from, to } = getLocalDatePeriod(fromStr, toStr)
  const durationMs = periodEnd.getTime() - periodStart.getTime() + 1
  const prevEnd = new Date(periodStart.getTime() - 1)
  const prevStart = new Date(prevEnd.getTime() - durationMs + 1)
  const prevFrom = getLocalDateString(prevStart)
  const prevTo = getLocalDateString(prevEnd)

  const channel: ReportChannelFilter =
    params.channel === 'local' || params.channel === 'retirada' || params.channel === 'delivery'
      ? params.channel
      : 'all'

  const orderWhereBase: Prisma.OrderWhereInput = {
    createdAt: { gte: periodStart, lte: periodEnd },
    ...(channel !== 'all' ? { type: channel } : {}),
  }

  const prevOrderWhere: Prisma.OrderWhereInput = {
    createdAt: { gte: prevStart, lte: prevEnd },
    ...(channel !== 'all' ? { type: channel } : {}),
  }

  const [
    categories,
    allProducts,
    allExtras,
    settings,
    orders,
    prevOrders,
    cashierTransactions,
    cashierSessions,
  ] = await Promise.all([
    prisma.category.findMany({ orderBy: categoryOrderBy, select: { id: true, name: true } }),
    prisma.product.findMany({
      include: { category: { select: { id: true, name: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.extra.findMany({ orderBy: { name: 'asc' } }),
    prisma.setting.findMany({
      where: { key: { in: ['card_debit_fee_pct', 'card_credit_fee_pct'] } },
    }),
    prisma.order.findMany({
      where: orderWhereBase,
      include: {
        user: { select: { id: true, name: true } },
        comanda: { select: { id: true, number: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                price: true,
                costPrice: true,
                categoryId: true,
                category: { select: { id: true, name: true } },
              },
            },
            extras: {
              include: {
                extra: { select: { id: true, name: true, price: true, costPrice: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.order.findMany({
      where: prevOrderWhere,
      select: {
        id: true,
        status: true,
        observations: true,
        subtotal: true,
        deliveryFee: true,
        total: true,
        items: {
          select: {
            quantity: true,
            unitPrice: true,
            totalPrice: true,
            unitCost: true,
            product: { select: { costPrice: true } },
            extras: {
              select: {
                quantity: true,
                price: true,
                unitCost: true,
                extra: { select: { costPrice: true } },
              },
            },
          },
        },
      },
    }),
    prisma.cashierTransaction.findMany({
      where: { createdAt: { gte: periodStart, lte: periodEnd } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.cashierSession.findMany({
      where: { openedAt: { gte: periodStart, lte: periodEnd } },
      orderBy: { openedAt: 'desc' },
      include: {
        transactions: true,
        orders: {
          where: { status: { not: 'cancelado' } },
          select: {
            id: true,
            total: true,
            status: true,
            paymentMethod: true,
            observations: true,
          },
        },
      },
    }),
  ])

  const settingsMap = Object.fromEntries(settings.map((s) => [s.key, s.value]))
  const debitFeePct = parseFeePct(settingsMap.card_debit_fee_pct, 1.99)
  const creditFeePct = parseFeePct(settingsMap.card_credit_fee_pct, 4.99)

  // Filter billable vs canceled
  const billableOrders = orders.filter((o) => o.status !== 'cancelado' && !isSemBaixaOrder(o.observations))
  const canceledOrders = orders.filter((o) => o.status === 'cancelado')

  // Previous period summary
  const prevBillable = prevOrders.filter((o) => o.status !== 'cancelado' && !isSemBaixaOrder(o.observations))
  let prevTotalSales = 0
  let prevProductRevenue = 0
  let prevDeliveryFees = 0
  let prevItemsSold = 0
  let prevCmvTotal = 0
  let prevCoveredRevenue = 0

  for (const o of prevBillable) {
    prevTotalSales = roundMoney(prevTotalSales + roundMoney(o.total))
    prevProductRevenue = roundMoney(prevProductRevenue + roundMoney(o.subtotal))
    prevDeliveryFees = roundMoney(prevDeliveryFees + roundMoney(o.deliveryFee))
    for (const it of o.items) {
      prevItemsSold += it.quantity
      const exUnitRev = it.extras.reduce((s, e) => s + e.price * e.quantity, 0)
      const itemRev =
        it.totalPrice != null && it.totalPrice > 0
          ? roundMoney(it.totalPrice)
          : roundMoney((it.unitPrice + exUnitRev) * it.quantity)
      const exTotalRev = roundMoney(exUnitRev * it.quantity)
      const baseRev = roundMoney(Math.max(0, itemRev - exTotalRev))

      const uCost = it.unitCost ?? it.product.costPrice
      if (uCost != null) {
        prevCmvTotal = roundMoney(prevCmvTotal + roundMoney(uCost * it.quantity))
        prevCoveredRevenue = roundMoney(prevCoveredRevenue + baseRev)
      }
      for (const ex of it.extras) {
        const eCost = ex.unitCost ?? ex.extra.costPrice
        if (eCost != null) {
          prevCmvTotal = roundMoney(prevCmvTotal + roundMoney(eCost * ex.quantity * it.quantity))
          prevCoveredRevenue = roundMoney(prevCoveredRevenue + roundMoney(ex.price * ex.quantity * it.quantity))
        }
      }
    }
  }

  // Current period accumulators
  let totalSales = 0
  let productRevenue = 0
  let deliveryFees = 0
  let itemsSold = 0
  let cmvProducts = 0
  let cmvExtras = 0
  let coveredRevenue = 0

  const operatingDaysSet = new Set<string>()
  const dailyMap = new Map<
    string,
    {
      date: string
      orders: number
      productRevenue: number
      deliveryFees: number
      totalRevenue: number
      cmvTotal: number
      coveredRevenue: number
    }
  >()

  const catAcc = new Map<
    string,
    { id: string; name: string; units: number; revenue: number; cmvTotal: number; coveredRevenue: number }
  >()
  for (const c of categories) {
    catAcc.set(c.id, { id: c.id, name: c.name, units: 0, revenue: 0, cmvTotal: 0, coveredRevenue: 0 })
  }

  const channelAcc: Record<
    'local' | 'retirada' | 'delivery',
    {
      count: number
      revenue: number
      subtotal: number
      deliveryFees: number
      cmvTotal: number
      coveredRevenue: number
    }
  > = {
    local: { count: 0, revenue: 0, subtotal: 0, deliveryFees: 0, cmvTotal: 0, coveredRevenue: 0 },
    retirada: { count: 0, revenue: 0, subtotal: 0, deliveryFees: 0, cmvTotal: 0, coveredRevenue: 0 },
    delivery: { count: 0, revenue: 0, subtotal: 0, deliveryFees: 0, cmvTotal: 0, coveredRevenue: 0 },
  }

  const prodAcc = new Map<
    string,
    {
      id: string
      name: string
      categoryId: string
      categoryName: string
      active: boolean
      currentPrice: number
      costPrice: number | null
      units: number
      baseRevenue: number
      extrasRevenue: number
      totalRevenue: number
      cmvTotal: number
      coveredRevenue: number
      daysSet: Set<string>
      byChannel: {
        local: { units: number; revenue: number }
        retirada: { units: number; revenue: number }
        delivery: { units: number; revenue: number }
      }
    }
  >()

  for (const p of allProducts) {
    prodAcc.set(p.id, {
      id: p.id,
      name: p.name,
      categoryId: p.categoryId,
      categoryName: p.category.name,
      active: p.active,
      currentPrice: p.price,
      costPrice: p.costPrice ?? null,
      units: 0,
      baseRevenue: 0,
      extrasRevenue: 0,
      totalRevenue: 0,
      cmvTotal: 0,
      coveredRevenue: 0,
      daysSet: new Set(),
      byChannel: {
        local: { units: 0, revenue: 0 },
        retirada: { units: 0, revenue: 0 },
        delivery: { units: 0, revenue: 0 },
      },
    })
  }

  const extraAcc = new Map<
    string,
    { id: string; name: string; price: number; costPrice: number | null; units: number; revenue: number; cmvTotal: number; hasCostCount: number }
  >()
  for (const ex of allExtras) {
    extraAcc.set(ex.id, {
      id: ex.id,
      name: ex.name,
      price: ex.price,
      costPrice: ex.costPrice ?? null,
      units: 0,
      revenue: 0,
      cmvTotal: 0,
      hasCostCount: 0,
    })
  }

  // Channel upsell + hourly + weekday + pairs + flavors + team
  const convInit = () => ({
    orders: 0,
    itemsQty: 0,
    multiItemOrders: 0,
    burgerOrders: 0,
    burgerWithDrink: 0,
    burgerWithSweet: 0,
    burgerWithExtra: 0,
    burgerWithBatata: 0,
    lancheOrders: 0,
    withDrink: 0,
    withSweet: 0,
  })
  const convAcc: Record<'local' | 'retirada' | 'delivery' | 'ALL', ReturnType<typeof convInit>> = {
    local: convInit(),
    retirada: convInit(),
    delivery: convInit(),
    ALL: convInit(),
  }

  const hourlyAcc = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: 0,
    revenue: 0,
    burgers: 0,
    lanches: 0,
    doces: 0,
    sucos: 0,
    refris: 0,
  }))

  const weekdayAcc = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    label: WEEKDAY_LABELS[weekday],
    daysSet: new Set<string>(),
    orders: 0,
    revenue: 0,
    localOrders: 0,
    retiradaOrders: 0,
    deliveryOrders: 0,
  }))

  const pairMap = new Map<string, { a: string; b: string; count: number; local: number; retirada: number; delivery: number }>()
  const flavorMap = new Map<string, Map<string, { units: number; revenue: number }>>()
  const waiterMap = new Map<
    string,
    {
      name: string
      ordersCount: number
      revenue: number
      withExtra: number
      withDrink: number
      withSweet: number
    }
  >()

  for (const o of billableOrders) {
    const ch = (o.type === 'local' || o.type === 'retirada' || o.type === 'delivery' ? o.type : 'retirada') as
      | 'local'
      | 'retirada'
      | 'delivery'
    const dayStr = getLocalDateString(o.createdAt)
    operatingDaysSet.add(dayStr)
    const { hour, weekday } = getBrazilHourAndWeekday(o.createdAt)

    totalSales = roundMoney(totalSales + roundMoney(o.total))
    productRevenue = roundMoney(productRevenue + roundMoney(o.subtotal))
    deliveryFees = roundMoney(deliveryFees + roundMoney(o.deliveryFee))

    let dailyEntry = dailyMap.get(dayStr)
    if (!dailyEntry) {
      dailyEntry = {
        date: dayStr,
        orders: 0,
        productRevenue: 0,
        deliveryFees: 0,
        totalRevenue: 0,
        cmvTotal: 0,
        coveredRevenue: 0,
      }
      dailyMap.set(dayStr, dailyEntry)
    }
    dailyEntry.orders += 1
    dailyEntry.productRevenue = roundMoney(dailyEntry.productRevenue + roundMoney(o.subtotal))
    dailyEntry.deliveryFees = roundMoney(dailyEntry.deliveryFees + roundMoney(o.deliveryFee))
    dailyEntry.totalRevenue = roundMoney(dailyEntry.totalRevenue + roundMoney(o.total))

    channelAcc[ch].count += 1
    channelAcc[ch].revenue = roundMoney(channelAcc[ch].revenue + roundMoney(o.total))
    channelAcc[ch].subtotal = roundMoney(channelAcc[ch].subtotal + roundMoney(o.subtotal))
    channelAcc[ch].deliveryFees = roundMoney(channelAcc[ch].deliveryFees + roundMoney(o.deliveryFee))

    hourlyAcc[hour].orders += 1
    hourlyAcc[hour].revenue = roundMoney(hourlyAcc[hour].revenue + roundMoney(o.subtotal))

    weekdayAcc[weekday].daysSet.add(dayStr)
    weekdayAcc[weekday].orders += 1
    weekdayAcc[weekday].revenue = roundMoney(weekdayAcc[weekday].revenue + roundMoney(o.subtotal))
    if (ch === 'local') weekdayAcc[weekday].localOrders += 1
    else if (ch === 'retirada') weekdayAcc[weekday].retiradaOrders += 1
    else weekdayAcc[weekday].deliveryOrders += 1

    let orderItemsQty = 0
    let hasBurger = false
    let hasBurgerExtra = false
    let hasBatata = false
    let hasLanche = false
    let hasDrink = false
    let hasSweet = false
    let hasAnyExtra = false
    const distinctProdNames = new Set<string>()

    for (const it of o.items) {
      const catName = it.product.category.name
      const catId = it.product.categoryId
      orderItemsQty += it.quantity
      itemsSold += it.quantity
      distinctProdNames.add(it.product.name)

      if (catName === 'Hambúrgueres') {
        hasBurger = true
        hourlyAcc[hour].burgers += it.quantity
      } else if (catName === 'Lanches') {
        hasLanche = true
        hourlyAcc[hour].lanches += it.quantity
        if (it.product.name.toLowerCase().includes('batata')) hasBatata = true
      } else if (catName === 'Doces') {
        hasSweet = true
        hourlyAcc[hour].doces += it.quantity
      } else if (catName === 'Sucos & Vitaminas') {
        hasDrink = true
        hourlyAcc[hour].sucos += it.quantity
      } else if (isDrinkCategory(catName)) {
        hasDrink = true
        hourlyAcc[hour].refris += it.quantity
      }

      const exUnitRev = it.extras.reduce((s, e) => s + e.price * e.quantity, 0)
      const itemRev =
        it.totalPrice != null && it.totalPrice > 0
          ? roundMoney(it.totalPrice)
          : roundMoney((it.unitPrice + exUnitRev) * it.quantity)
      const itemExtrasRev = roundMoney(exUnitRev * it.quantity)
      const itemBaseRev = roundMoney(Math.max(0, itemRev - itemExtrasRev))

      // Product CMV
      const unitCost = it.unitCost ?? it.product.costPrice
      let itemBaseCost = 0
      let itemCoveredRev = 0
      if (unitCost != null) {
        itemBaseCost = roundMoney(unitCost * it.quantity)
        cmvProducts = roundMoney(cmvProducts + itemBaseCost)
        coveredRevenue = roundMoney(coveredRevenue + itemBaseRev)
        itemCoveredRev = roundMoney(itemCoveredRev + itemBaseRev)
      }

      // Extras CMV
      let itemExtrasCost = 0
      if (it.extras.length > 0) {
        hasAnyExtra = true
        if (catName === 'Hambúrgueres') hasBurgerExtra = true
      }

      for (const ex of it.extras) {
        const exUnits = ex.quantity * it.quantity
        const exRev = roundMoney(ex.price * exUnits)
        const exUnitCost = ex.unitCost ?? ex.extra.costPrice
        let exCost = 0
        if (exUnitCost != null) {
          exCost = roundMoney(exUnitCost * exUnits)
          cmvExtras = roundMoney(cmvExtras + exCost)
          coveredRevenue = roundMoney(coveredRevenue + exRev)
          itemCoveredRev = roundMoney(itemCoveredRev + exRev)
          itemExtrasCost = roundMoney(itemExtrasCost + exCost)
        }

        const ea = extraAcc.get(ex.extraId)
        if (ea) {
          ea.units += exUnits
          ea.revenue = roundMoney(ea.revenue + exRev)
          if (exUnitCost != null) {
            ea.cmvTotal = roundMoney(ea.cmvTotal + exCost)
            ea.hasCostCount += exUnits
          }
        }
      }

      const totalItemCost = roundMoney(itemBaseCost + itemExtrasCost)
      dailyEntry.cmvTotal = roundMoney(dailyEntry.cmvTotal + totalItemCost)
      dailyEntry.coveredRevenue = roundMoney(dailyEntry.coveredRevenue + itemCoveredRev)

      channelAcc[ch].cmvTotal = roundMoney(channelAcc[ch].cmvTotal + totalItemCost)
      channelAcc[ch].coveredRevenue = roundMoney(channelAcc[ch].coveredRevenue + itemCoveredRev)

      const ca = catAcc.get(catId)
      if (ca) {
        ca.units += it.quantity
        ca.revenue = roundMoney(ca.revenue + itemRev)
        ca.cmvTotal = roundMoney(ca.cmvTotal + totalItemCost)
        ca.coveredRevenue = roundMoney(ca.coveredRevenue + itemCoveredRev)
      }

      const pa = prodAcc.get(it.productId)
      if (pa) {
        pa.units += it.quantity
        pa.baseRevenue = roundMoney(pa.baseRevenue + itemBaseRev)
        pa.extrasRevenue = roundMoney(pa.extrasRevenue + itemExtrasRev)
        pa.totalRevenue = roundMoney(pa.totalRevenue + itemRev)
        pa.cmvTotal = roundMoney(pa.cmvTotal + itemBaseCost)
        if (unitCost != null) pa.coveredRevenue = roundMoney(pa.coveredRevenue + itemBaseRev)
        pa.daysSet.add(dayStr)
        pa.byChannel[ch].units += it.quantity
        pa.byChannel[ch].revenue = roundMoney(pa.byChannel[ch].revenue + itemRev)
      }

      // Flavors
      if (it.flavors) {
        try {
          const parsed = JSON.parse(it.flavors)
          const flList = Array.isArray(parsed) ? parsed : [parsed]
          let fMap = flavorMap.get(it.product.name)
          if (!fMap) {
            fMap = new Map()
            flavorMap.set(it.product.name, fMap)
          }
          for (const f of flList) {
            const fname = String(f || '').trim()
            if (!fname) continue
            const cur = fMap.get(fname) || { units: 0, revenue: 0 }
            cur.units += it.quantity
            cur.revenue = roundMoney(cur.revenue + itemRev)
            fMap.set(fname, cur)
          }
        } catch {}
      }
    }

    for (const target of [convAcc[ch], convAcc.ALL]) {
      target.orders += 1
      target.itemsQty += orderItemsQty
      if (orderItemsQty >= 2) target.multiItemOrders += 1
      if (hasDrink) target.withDrink += 1
      if (hasSweet) target.withSweet += 1
      if (hasLanche) target.lancheOrders += 1
      if (hasBurger) {
        target.burgerOrders += 1
        if (hasDrink) target.burgerWithDrink += 1
        if (hasSweet) target.burgerWithSweet += 1
        if (hasBurgerExtra) target.burgerWithExtra += 1
        if (hasBatata) target.burgerWithBatata += 1
      }
    }

    // Pairs
    const prodNamesArr = Array.from(distinctProdNames).sort()
    for (let i = 0; i < prodNamesArr.length; i++) {
      for (let j = i + 1; j < prodNamesArr.length; j++) {
        const key = `${prodNamesArr[i]} || ${prodNamesArr[j]}`
        let entry = pairMap.get(key)
        if (!entry) {
          entry = { a: prodNamesArr[i], b: prodNamesArr[j], count: 0, local: 0, retirada: 0, delivery: 0 }
          pairMap.set(key, entry)
        }
        entry.count += 1
        entry[ch] += 1
      }
    }

    // Team / Waiter ranking (for local / presencial / all orders)
    const opName = (o.operatorName || o.user?.name || 'Cliente / Autoatendimento').trim()
    let wEntry = waiterMap.get(opName)
    if (!wEntry) {
      wEntry = { name: opName, ordersCount: 0, revenue: 0, withExtra: 0, withDrink: 0, withSweet: 0 }
      waiterMap.set(opName, wEntry)
    }
    wEntry.ordersCount += 1
    wEntry.revenue = roundMoney(wEntry.revenue + roundMoney(o.subtotal))
    if (hasAnyExtra) wEntry.withExtra += 1
    if (hasDrink) wEntry.withDrink += 1
    if (hasSweet) wEntry.withSweet += 1
  }

  // Payment breakdown (reusing cashier.ts helper)
  const { breakdown: rawPaymentBreakdown } = parsePaymentBreakdownForOrders(billableOrders as any)
  const paymentSum = Object.values(rawPaymentBreakdown).reduce((s, p) => s + p.total, 0)
  const paymentBreakdown: Record<string, { count: number; revenue: number; pct: number }> = {}
  for (const [k, v] of Object.entries(rawPaymentBreakdown)) {
    paymentBreakdown[k] = {
      count: v.count,
      revenue: roundMoney(v.total),
      pct: pct(v.total, paymentSum),
    }
  }

  // DRE & Cashier expenses
  const debitRevenue = roundMoney(paymentBreakdown.cartao_debito?.revenue || 0)
  const creditRevenue = roundMoney(paymentBreakdown.cartao_credito?.revenue || 0)
  const debitFeeAmount = roundMoney(debitRevenue * (debitFeePct / 100))
  const creditFeeAmount = roundMoney(creditRevenue * (creditFeePct / 100))
  const totalCardFees = roundMoney(debitFeeAmount + creditFeeAmount)

  const expenseReasonMap = new Map<string, { reason: string; amount: number; count: number; isOperational: boolean }>()
  const txReasonMap = new Map<string, { type: string; reason: string; count: number; total: number }>()
  let cashierExpenses = 0
  let cashierSangrias = 0
  let cashierInflows = 0

  for (const tx of cashierTransactions) {
    const tType = String(tx.type || '').toLowerCase().trim()
    const reason = tx.reason || 'Outros'
    const txKey = `${tType}::${reason}`
    const txCur = txReasonMap.get(txKey) || { type: tType, reason, count: 0, total: 0 }
    txCur.count += 1
    txCur.total = roundMoney(txCur.total + tx.amount)
    txReasonMap.set(txKey, txCur)

    if (tType === 'entrada') {
      cashierInflows = roundMoney(cashierInflows + tx.amount)
    } else if (tType === 'retirada') {
      const isOperational = !NON_OPERATIONAL_OUTFLOW_REASONS.has(reason)
      if (isOperational) cashierExpenses = roundMoney(cashierExpenses + tx.amount)
      else cashierSangrias = roundMoney(cashierSangrias + tx.amount)

      const cur = expenseReasonMap.get(reason) || { reason, amount: 0, count: 0, isOperational }
      cur.amount = roundMoney(cur.amount + tx.amount)
      cur.count += 1
      expenseReasonMap.set(reason, cur)
    }
  }

  const cmvTotal = roundMoney(cmvProducts + cmvExtras)
  const grossProfitOnCovered = roundMoney(coveredRevenue - cmvTotal)
  const grossBalanceAll = roundMoney(productRevenue - cmvTotal)
  const grossTotalRevenue = roundMoney(productRevenue + deliveryFees)
  const estimatedNetResult = roundMoney(grossTotalRevenue - cmvTotal - totalCardFees - cashierExpenses)

  const prevGrossProfitOnCovered = roundMoney(prevCoveredRevenue - prevCmvTotal)
  const orderCount = billableOrders.length
  const avgTicket = orderCount > 0 ? roundMoney(totalSales / orderCount) : 0
  const prevAvgTicket = prevBillable.length > 0 ? roundMoney(prevTotalSales / prevBillable.length) : 0
  const canceledRevenue = roundMoney(canceledOrders.reduce((s, o) => s + roundMoney(o.total), 0))

  // Daily series sorted
  const dailySeries: DailySeriesPoint[] = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      ...d,
      label: formatBrDateShort(d.date),
      grossProfit: roundMoney(d.coveredRevenue - d.cmvTotal),
      avgTicket: d.orders > 0 ? roundMoney(d.totalRevenue / d.orders) : 0,
    }))

  // Category breakdown
  const categoryBreakdown = Array.from(catAcc.values())
    .filter((c) => c.units > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .map((c) => {
      const gp = roundMoney(c.coveredRevenue - c.cmvTotal)
      return {
        id: c.id,
        name: c.name,
        units: c.units,
        revenue: c.revenue,
        pctRevenue: pct(c.revenue, productRevenue),
        cmvTotal: c.cmvTotal,
        coveredRevenue: c.coveredRevenue,
        grossProfitOnCovered: gp,
        marginPct: c.coveredRevenue > 0 ? pct(gp, c.coveredRevenue) : null,
        cmvPct: c.coveredRevenue > 0 ? pct(c.cmvTotal, c.coveredRevenue) : null,
        coveragePct: pct(c.coveredRevenue, c.revenue),
      }
    })

  // Products Report + ABC Classification (on totalRevenue across products)
  const rawProductRows = Array.from(prodAcc.values()).sort((a, b) => b.totalRevenue - a.totalRevenue)
  const totalProductsRevSum = rawProductRows.reduce((s, r) => s + r.totalRevenue, 0)
  const totalProductsUnitsSum = rawProductRows.reduce((s, r) => s + r.units, 0)

  let cumulativeRev = 0
  const productRows: ProductReportRow[] = rawProductRows.map((p) => {
    const hasCost = p.costPrice != null
    const avgSellingPrice = p.units > 0 ? roundMoney(p.baseRevenue / p.units) : p.currentPrice
    const grossProfit = hasCost ? roundMoney(p.coveredRevenue - p.cmvTotal) : 0
    const unitProfit = hasCost ? roundMoney(avgSellingPrice - (p.costPrice as number)) : null
    const marginPct = hasCost && avgSellingPrice > 0 && unitProfit !== null ? pct(unitProfit, avgSellingPrice) : null
    const cmvPct = hasCost && avgSellingPrice > 0 ? pct(p.costPrice as number, avgSellingPrice) : null
    const markup = hasCost && (p.costPrice as number) > 0 ? roundMoney(avgSellingPrice / (p.costPrice as number)) : null

    let abcClass: 'A' | 'B' | 'C' | '—' = '—'
    if (p.totalRevenue > 0 && totalProductsRevSum > 0) {
      const prevCumPct = (cumulativeRev / totalProductsRevSum) * 100
      cumulativeRev = roundMoney(cumulativeRev + p.totalRevenue)
      if (prevCumPct < 80) abcClass = 'A'
      else if (prevCumPct < 95) abcClass = 'B'
      else abcClass = 'C'
    }

    return {
      id: p.id,
      name: p.name,
      categoryId: p.categoryId,
      categoryName: p.categoryName,
      active: p.active,
      currentPrice: p.currentPrice,
      costPrice: p.costPrice,
      hasCost,
      units: p.units,
      baseRevenue: p.baseRevenue,
      extrasRevenue: p.extrasRevenue,
      totalRevenue: p.totalRevenue,
      avgSellingPrice,
      cmvTotal: p.cmvTotal,
      coveredRevenue: p.coveredRevenue,
      grossProfit,
      unitProfit,
      marginPct,
      cmvPct,
      markup,
      abcClass,
      shareRevenuePct: pct(p.totalRevenue, totalProductsRevSum),
      shareUnitsPct: pct(p.units, totalProductsUnitsSum),
      daysSold: p.daysSet.size,
      byChannel: p.byChannel,
    }
  })

  const missingProducts = productRows.filter((p) => !p.hasCost)
  const topMissing = missingProducts
    .filter((p) => p.units > 0 || p.active)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)
    .slice(0, 15)

  const extrasRows: ExtraReportRow[] = Array.from(extraAcc.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((e) => {
      const hasCost = e.costPrice != null
      const gp = hasCost ? roundMoney(e.revenue - e.cmvTotal) : null
      return {
        id: e.id,
        name: e.name,
        price: e.price,
        costPrice: e.costPrice,
        units: e.units,
        revenue: e.revenue,
        cmvTotal: e.cmvTotal,
        grossProfit: gp,
        marginPct: hasCost && e.revenue > 0 && gp !== null ? pct(gp, e.revenue) : null,
      }
    })

  // Menu Engineering Matrix per category
  const menuEngCategories: MenuEngineeringCategory[] = []
  for (const cat of categories) {
    const catProds = productRows.filter((p) => p.categoryId === cat.id && p.units > 0)
    if (catProds.length === 0) continue

    const totalUnits = catProds.reduce((s, p) => s + p.units, 0)
    const popThresholdPct = roundMoney((100 / catProds.length) * 0.7)

    // Weighted average unit profit among products with CMV
    const withCost = catProds.filter((p) => p.hasCost && p.unitProfit !== null)
    const unitsWithCost = withCost.reduce((s, p) => s + p.units, 0)
    const profitSumWithCost = withCost.reduce((s, p) => s + (p.unitProfit as number) * p.units, 0)
    const avgUnitProfit = unitsWithCost > 0 ? roundMoney(profitSumWithCost / unitsWithCost) : 0

    const counts: Record<MenuQuadrant, number> = {
      estrela: 0,
      burro_carga: 0,
      quebra_cabeca: 0,
      abacaxi: 0,
      sem_cmv: 0,
    }

    const items: MenuEngineeringItem[] = catProds.map((p) => {
      const popularityPct = pct(p.units, totalUnits)
      let quadrant: MenuQuadrant = 'sem_cmv'
      if (p.hasCost && p.unitProfit !== null && unitsWithCost > 0) {
        const highPop = popularityPct >= popThresholdPct
        const highProfit = p.unitProfit >= avgUnitProfit
        if (highPop && highProfit) quadrant = 'estrela'
        else if (highPop && !highProfit) quadrant = 'burro_carga'
        else if (!highPop && highProfit) quadrant = 'quebra_cabeca'
        else quadrant = 'abacaxi'
      }
      counts[quadrant] += 1

      return {
        id: p.id,
        name: p.name,
        price: p.avgSellingPrice,
        costPrice: p.costPrice,
        units: p.units,
        popularityPct,
        unitProfit: p.unitProfit,
        totalProfit: p.grossProfit,
        revenue: p.baseRevenue,
        marginPct: p.marginPct,
        cmvPct: p.cmvPct,
        quadrant,
      }
    })

    menuEngCategories.push({
      categoryId: cat.id,
      categoryName: cat.name,
      totalUnits,
      popThresholdPct,
      avgUnitProfit,
      counts,
      items,
    })
  }

  // Channel conversion summary
  const formatConv = (c: ReturnType<typeof convInit>) => ({
    orders: c.orders,
    burgerOrders: c.burgerOrders,
    lancheOrders: c.lancheOrders,
    drinkAttachPct: pct(c.withDrink, c.orders),
    sweetAttachPct: pct(c.withSweet, c.orders),
    burgerDrinkPct: pct(c.burgerWithDrink, c.burgerOrders),
    burgerSweetPct: pct(c.burgerWithSweet, c.burgerOrders),
    burgerExtraPct: pct(c.burgerWithExtra, c.burgerOrders),
    batataBurgerPct: pct(c.burgerWithBatata, c.burgerOrders),
    multiItemPct: pct(c.multiItemOrders, c.orders),
    avgItemsPerOrder: c.orders > 0 ? roundMoney(c.itemsQty / c.orders) : 0,
  })

  // Flavors
  const topFlavors = Array.from(flavorMap.entries())
    .map(([productName, fMap]) => {
      const totalUnits = Array.from(fMap.values()).reduce((s, f) => s + f.units, 0)
      return {
        productName,
        totalUnits,
        flavors: Array.from(fMap.entries())
          .sort((a, b) => b[1].units - a[1].units)
          .map(([name, val]) => ({
            name,
            units: val.units,
            pct: pct(val.units, totalUnits),
            revenue: val.revenue,
          })),
      }
    })
    .filter((x) => x.totalUnits > 0)
    .sort((a, b) => b.totalUnits - a.totalUnits)

  // Cashier Sessions formatted
  const formattedSessions = cashierSessions.map((s) => {
    let totalInflows = 0
    let totalOutflows = 0
    for (const t of s.transactions) {
      const tType = String(t.type || '').toLowerCase().trim()
      if (tType === 'entrada') totalInflows = roundMoney(totalInflows + t.amount)
      else if (tType === 'retirada') totalOutflows = roundMoney(totalOutflows + t.amount)
    }
    const billable = s.orders.filter((o) => o.status !== 'cancelado' && !isSemBaixaOrder(o.observations))
    const finalized = billable.filter((o) => o.status === 'entregue')
    const { breakdown: finBd } = parsePaymentBreakdownForOrders(finalized as any)
    const cashSales = roundMoney(finBd.dinheiro?.total || 0)
    const pixSales = roundMoney(finBd.pix?.total || 0)
    const cardSales = roundMoney((finBd.cartao_debito?.total || 0) + (finBd.cartao_credito?.total || 0))
    const totalSalesSess = roundMoney(cashSales + pixSales + cardSales)
    const initialAmount = roundMoney(s.initialAmount || 0)
    const expectedCash =
      s.status === 'fechado' && s.expectedCash != null
        ? roundMoney(s.expectedCash)
        : roundMoney(initialAmount + totalInflows - totalOutflows + cashSales)
    const finalAmount = s.finalAmount != null ? roundMoney(s.finalAmount) : null
    const difference = finalAmount != null ? roundMoney(finalAmount - expectedCash) : null

    return {
      id: s.id,
      sessionNumber: s.sessionNumber,
      status: s.status,
      operatorName: s.operatorName,
      openedAt: s.openedAt.toISOString(),
      closedAt: s.closedAt ? s.closedAt.toISOString() : null,
      initialAmount,
      finalAmount,
      expectedCash,
      difference,
      cashSales,
      pixSales,
      cardSales,
      totalSales: totalSalesSess,
      totalInflows,
      totalOutflows,
      ordersCount: billable.length,
      notes: s.notes,
    }
  })

  return {
    meta: {
      from,
      to,
      prevFrom,
      prevTo,
      channel,
      operatingDaysCount: operatingDaysSet.size,
      debitFeePct,
      creditFeePct,
      earliestOrderDate,
      categories,
    },
    overview: {
      kpis: {
        totalSales,
        prevTotalSales,
        productRevenue,
        prevProductRevenue,
        deliveryFees,
        prevDeliveryFees,
        orderCount,
        prevOrderCount: prevBillable.length,
        itemsSold,
        prevItemsSold,
        avgTicket,
        prevAvgTicket,
        avgItemsPerOrder: orderCount > 0 ? roundMoney(itemsSold / orderCount) : 0,
        cmvTotal,
        prevCmvTotal,
        coveredRevenue,
        cmvCoveragePct: pct(coveredRevenue, productRevenue),
        grossProfitOnCovered,
        prevGrossProfitOnCovered,
        grossMarginPct: pct(grossProfitOnCovered, coveredRevenue),
        cmvPct: pct(cmvTotal, coveredRevenue),
        grossBalanceAll,
        canceledCount: canceledOrders.length,
        canceledRevenue,
        cancellationRate: orders.length > 0 ? pct(canceledOrders.length, orders.length) : 0,
      },
      dre: {
        grossProductRevenue: productRevenue,
        deliveryFees,
        grossTotalRevenue,
        cmvProducts,
        cmvExtras,
        cmvTotal,
        cmvCoveragePct: pct(coveredRevenue, productRevenue),
        grossProfit: grossBalanceAll,
        grossProfitOnCovered,
        debitRevenue,
        debitFeePct,
        debitFeeAmount,
        creditRevenue,
        creditFeePct,
        creditFeeAmount,
        totalCardFees,
        cashierExpenses,
        cashierSangrias,
        cashierInflows,
        expensesByReason: Array.from(expenseReasonMap.values()).sort((a, b) => b.amount - a.amount),
        estimatedNetResult,
        estimatedNetMarginPct: pct(estimatedNetResult, grossTotalRevenue),
      },
      paymentBreakdown,
      channelBreakdown: {
        local: {
          ...channelAcc.local,
          avgTicket: channelAcc.local.count > 0 ? roundMoney(channelAcc.local.revenue / channelAcc.local.count) : 0,
          pctOrders: pct(channelAcc.local.count, orderCount),
          pctRevenue: pct(channelAcc.local.revenue, totalSales),
          grossProfitOnCovered: roundMoney(channelAcc.local.coveredRevenue - channelAcc.local.cmvTotal),
          grossMarginPct: pct(
            roundMoney(channelAcc.local.coveredRevenue - channelAcc.local.cmvTotal),
            channelAcc.local.coveredRevenue
          ),
        },
        retirada: {
          ...channelAcc.retirada,
          avgTicket: channelAcc.retirada.count > 0 ? roundMoney(channelAcc.retirada.revenue / channelAcc.retirada.count) : 0,
          pctOrders: pct(channelAcc.retirada.count, orderCount),
          pctRevenue: pct(channelAcc.retirada.revenue, totalSales),
          grossProfitOnCovered: roundMoney(channelAcc.retirada.coveredRevenue - channelAcc.retirada.cmvTotal),
          grossMarginPct: pct(
            roundMoney(channelAcc.retirada.coveredRevenue - channelAcc.retirada.cmvTotal),
            channelAcc.retirada.coveredRevenue
          ),
        },
        delivery: {
          ...channelAcc.delivery,
          avgTicket: channelAcc.delivery.count > 0 ? roundMoney(channelAcc.delivery.revenue / channelAcc.delivery.count) : 0,
          pctOrders: pct(channelAcc.delivery.count, orderCount),
          pctRevenue: pct(channelAcc.delivery.revenue, totalSales),
          grossProfitOnCovered: roundMoney(channelAcc.delivery.coveredRevenue - channelAcc.delivery.cmvTotal),
          grossMarginPct: pct(
            roundMoney(channelAcc.delivery.coveredRevenue - channelAcc.delivery.cmvTotal),
            channelAcc.delivery.coveredRevenue
          ),
        },
      },
      dailySeries,
      categoryBreakdown,
    },
    productsReport: {
      rows: productRows,
      extrasRows,
      missingCmvSummary: {
        totalProducts: productRows.length,
        withCmvCount: productRows.length - missingProducts.length,
        withoutCmvCount: missingProducts.length,
        uncoveredRevenue: roundMoney(productRevenue - coveredRevenue),
        uncoveredUnits: missingProducts.reduce((s, p) => s + p.units, 0),
        topMissing,
      },
    },
    menuEngineering: {
      categories: menuEngCategories,
    },
    channelsAndUpsell: {
      conversionByChannel: {
        local: formatConv(convAcc.local),
        retirada: formatConv(convAcc.retirada),
        delivery: formatConv(convAcc.delivery),
        ALL: formatConv(convAcc.ALL),
      },
      hourly: hourlyAcc,
      weekdays: [1, 2, 3, 4, 5, 6, 0].map((wd) => {
        const w = weekdayAcc[wd]
        const daysCount = w.daysSet.size
        return {
          weekday: w.weekday,
          label: w.label,
          daysCount,
          orders: w.orders,
          avgOrders: daysCount > 0 ? roundMoney(w.orders / daysCount) : 0,
          revenue: w.revenue,
          avgRevenue: daysCount > 0 ? roundMoney(w.revenue / daysCount) : 0,
          localOrders: w.localOrders,
          retiradaOrders: w.retiradaOrders,
          deliveryOrders: w.deliveryOrders,
        }
      }),
      topPairs: Array.from(pairMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 15),
      topFlavors,
    },
    cashierAndTeam: {
      sessions: formattedSessions,
      transactionsByReason: Array.from(txReasonMap.values()).sort((a, b) => b.total - a.total),
      waiterRanking: Array.from(waiterMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .map((w) => ({
          name: w.name,
          ordersCount: w.ordersCount,
          revenue: w.revenue,
          avgTicket: w.ordersCount > 0 ? roundMoney(w.revenue / w.ordersCount) : 0,
          extraRatePct: pct(w.withExtra, w.ordersCount),
          drinkRatePct: pct(w.withDrink, w.ordersCount),
          sweetRatePct: pct(w.withSweet, w.ordersCount),
        })),
    },
  }
}
