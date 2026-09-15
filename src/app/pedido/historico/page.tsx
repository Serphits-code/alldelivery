'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PublicLayout } from '@/components/public/public-layout'
import { useOrderHistoryStore } from '@/store/order-history'
import { useCustomerProfileStore } from '@/store/customer-profile'
import { useCartStore } from '@/store/cart'
import {
  getOrderStatusLabel,
  getOrderStatusColor,
  formatCurrency,
  formatDate,
  formatDateShort,
} from '@/lib/utils'
import {
  CalendarDays,
  Clock,
  Package,
  RotateCcw,
  Sparkles,
  ArrowRight,
  ChevronDown,
  ShoppingBag,
  CheckCircle,
  Truck,
  ChefHat,
  Loader2,
} from 'lucide-react'
import toast from 'react-hot-toast'

type HistoryFilter = 'todos' | 'andamento' | 'prontos' | 'cancelados'

interface HistoryOrder {
  orderId: string
  orderNumber: number
  status: string
  type?: string
  total: number
  createdAt: string
}

function isInProgress(status: string) {
  return ['novo', 'em_preparo', 'em_rota'].includes(status)
}

function isFinished(status: string) {
  return ['entregue', 'pronto_retirada'].includes(status)
}

function getDateGroupLabel(date: string) {
  const value = new Date(date)
  const today = new Date()
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const startValue = new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const diffDays = Math.round((startToday - startValue) / 86400000)

  if (diffDays === 0) return 'Hoje'
  if (diffDays === 1) return 'Ontem'
  return formatDateShort(value)
}

function getOrderTypeLabel(type?: string) {
  if (type === 'retirada') return 'Retirada'
  if (type === 'local') return 'Local'
  return 'Delivery'
}

function matchesFilter(order: HistoryOrder, filter: HistoryFilter) {
  if (filter === 'todos') return true
  if (filter === 'andamento') return isInProgress(order.status)
  if (filter === 'prontos') return isFinished(order.status)
  return order.status === 'cancelado'
}

interface OrderCardProps {
  order: HistoryOrder
  featured?: boolean
  onReorder: (orderId: string) => void
  isReordering: boolean
}

function getStatusBadgeStyle(status: string) {
  switch (status) {
    case 'entregue':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-700'
    case 'pronto_retirada':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-700'
    case 'em_rota':
      return 'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/80 dark:text-purple-300 dark:border-purple-700'
    case 'em_preparo':
      return 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/80 dark:text-blue-300 dark:border-blue-700'
    case 'cancelado':
      return 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-700'
    default:
      return 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/80 dark:text-sky-300 dark:border-sky-700'
  }
}

function OrderHistoryCard({ order, featured = false, onReorder, isReordering }: OrderCardProps) {
  return (
    <div
      className={`rounded-2xl border transition-all duration-200 p-4 ${
        featured
          ? 'border-amber-400 bg-white ring-2 ring-amber-400/25 shadow-md dark:border-amber-500/80 dark:ring-amber-500/30 dark:bg-slate-900'
          : 'border-gray-200 bg-white hover:border-gray-300 shadow-sm hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-base font-black text-gray-950 dark:text-white tracking-tight">
              Pedido #{order.orderNumber}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-black border ${getStatusBadgeStyle(
                order.status
              )}`}
            >
              {getOrderStatusLabel(order.status)}
            </span>
            {featured && (
              <span className="rounded-full bg-amber-100 text-amber-950 border border-amber-300 dark:bg-amber-400 dark:text-gray-950 dark:border-amber-300 text-[11px] font-black px-2.5 py-0.5 shadow-sm">
                Mais recente
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-600 dark:text-gray-200 font-medium">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-gray-400 dark:text-gray-300" />
              {formatDate(order.createdAt)}
            </span>
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span className="font-bold text-gray-800 dark:text-amber-300">
              {getOrderTypeLabel(order.type)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-gray-100 dark:border-slate-800">
          <div className="text-left sm:text-right">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block sm:hidden">Total</span>
            <span className="text-lg font-black text-gray-950 dark:text-white tracking-tight">
              {formatCurrency(order.total)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onReorder(order.orderId)}
              disabled={isReordering}
              title="Adicionar itens deste pedido ao carrinho"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-gray-950 px-3.5 py-2 text-xs font-black transition active:scale-95 shadow-sm hover:shadow border border-amber-300/70 disabled:opacity-50 cursor-pointer"
            >
              {isReordering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-950" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 stroke-[2.5] text-gray-950" />
              )}
              <span>Pedir Novamente</span>
            </button>

            <Link
              href={`/pedido/${order.orderId}`}
              className="inline-flex items-center justify-center p-2 rounded-xl border border-gray-300 bg-gray-100 text-gray-800 hover:bg-gray-200 hover:text-gray-950 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 transition active:scale-95 shadow-sm"
              title="Acompanhar ou ver detalhes"
            >
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function OrderHistoryPage() {
  const router = useRouter()
  const { orders, updateStatus } = useOrderHistoryStore()
  const customerProfile = useCustomerProfileStore()
  const { addItem } = useCartStore()

  const [filter, setFilter] = useState<HistoryFilter>('todos')
  const [reorderingId, setReorderingId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(5)

  // Dados personalizados de boas-vindas
  const [customerName, setCustomerName] = useState(customerProfile.name || '')
  const [favoriteCategory, setFavoriteCategory] = useState<string | null>(customerProfile.favoriteCategory || null)
  const [favoriteCategorySlug, setFavoriteCategorySlug] = useState<string | null>(customerProfile.favoriteCategorySlug || null)

  // Consulta telefone e dados atualizados do cliente
  useEffect(() => {
    async function loadCustomerData() {
      let phone = customerProfile.phone?.replace(/\D/g, '')

      // Se não temos o telefone no profile mas há pedidos no histórico, buscamos do último pedido
      if (!phone && orders.length > 0) {
        try {
          const res = await fetch(`/api/public/orders/${orders[0].orderId}`)
          if (res.ok) {
            const data = await res.json()
            if (data.customerPhone) {
              phone = data.customerPhone.replace(/\D/g, '')
              if (data.customerName && !customerName) {
                setCustomerName(data.customerName)
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (!phone || phone.length < 8) return

      try {
        const res = await fetch(`/api/public/customer-lookup?phone=${phone}`)
        if (res.ok) {
          const data = await res.json()
          if (data.found) {
            if (data.name) setCustomerName(data.name)
            if (data.favoriteCategory) setFavoriteCategory(data.favoriteCategory)
            if (data.favoriteCategorySlug) setFavoriteCategorySlug(data.favoriteCategorySlug)
            customerProfile.setProfile(phone, data.name || customerName, data.favoriteCategory, data.favoriteCategorySlug)
          }
        }
      } catch {
        // ignore
      }
    }

    loadCustomerData()
  }, [customerProfile.phone, orders.length])

  // Polling de status dos pedidos
  useEffect(() => {
    if (orders.length === 0) return

    const fetchStatuses = async () => {
      try {
        const ids = orders.map((o) => o.orderId).join(',')
        const res = await fetch(`/api/public/orders/statuses?ids=${ids}`)
        if (res.ok) {
          const data = await res.json()
          Object.entries(data).forEach(([id, info]) => {
            const statusInfo = info as { status: string; type?: string; pixConfirmed?: boolean }
            updateStatus(id, statusInfo.status, statusInfo.type)
          })
        }
      } catch {
        // silently fail
      }
    }

    fetchStatuses()
    const interval = setInterval(fetchStatuses, 30000)
    return () => clearInterval(interval)
  }, [orders.length, updateStatus])

  // Handler para refazer pedido
  const handleReorder = async (orderId: string) => {
    setReorderingId(orderId)
    try {
      const res = await fetch(`/api/public/orders/${orderId}`)
      if (!res.ok) throw new Error('Não foi possível buscar os itens do pedido')
      const data = await res.json()

      if (!data.items || data.items.length === 0) {
        toast.error('Este pedido não possui itens cadastrados para repetir.')
        return
      }

      let addedCount = 0
      for (const item of data.items) {
        if (!item.product) continue

        let flavors: { name: string; price: number | null }[] = []
        if (item.flavors) {
          try {
            const parsed = JSON.parse(item.flavors)
            if (Array.isArray(parsed)) {
              flavors = parsed.map((name: string) => ({ name, price: null }))
            }
          } catch {
            // ignore
          }
        }

        const extras = Array.isArray(item.extras)
          ? item.extras.map((e: { extraId: string; extra?: { name: string }; price: number; quantity: number }) => ({
              extraId: e.extraId,
              name: e.extra?.name || 'Adicional',
              price: e.price || 0,
              quantity: e.quantity || 1,
            }))
          : []

        const complements = Array.isArray(item.complements)
          ? item.complements.map((c: { complement?: { name: string } }) => c.complement?.name || '').filter(Boolean)
          : []

        addItem({
          productId: item.productId,
          name: item.product.name,
          price: item.product.price,
          image: item.product.image || null,
          quantity: item.quantity || 1,
          observations: item.observations || '',
          extras,
          flavors,
          complements,
        })
        addedCount += item.quantity || 1
      }

      toast.success(
        `${addedCount} ite${addedCount > 1 ? 'ns' : 'm'} adicionado ao seu carrinho!`,
        { icon: '🛒', duration: 2500 }
      )
      router.push('/carrinho')
    } catch {
      toast.error('Erro ao repetir pedido. Tente novamente.')
    } finally {
      setReorderingId(null)
    }
  }

  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders]
  )

  const filteredOrders = useMemo(
    () => sortedOrders.filter((order) => matchesFilter(order, filter)),
    [sortedOrders, filter]
  )

  const activeOrders = useMemo(
    () => sortedOrders.filter((order) => isInProgress(order.status)),
    [sortedOrders]
  )

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleCount),
    [filteredOrders, visibleCount]
  )

  const hasMoreOrders = filteredOrders.length > visibleCount

  const stats = useMemo(() => ({
    all: sortedOrders.length,
    active: sortedOrders.filter((order) => isInProgress(order.status)).length,
    finished: sortedOrders.filter((order) => isFinished(order.status)).length,
    canceled: sortedOrders.filter((order) => order.status === 'cancelado').length,
  }), [sortedOrders])

  const filterTabs: { key: HistoryFilter; label: string; count: number }[] = [
    { key: 'todos', label: 'Todos', count: stats.all },
    { key: 'andamento', label: 'Em andamento', count: stats.active },
    { key: 'prontos', label: 'Finalizados', count: stats.finished },
    { key: 'cancelados', label: 'Cancelados', count: stats.canceled },
  ]

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-6">

        {/* ── Banner de Boas-Vindas com Categoria Favorita ──────────────── */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-6 text-white shadow-xl border border-amber-400/40 dark:border-amber-500/30">
          {/* Luzes decorativas no fundo */}
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/20 dark:bg-amber-500/10 blur-2xl pointer-events-none" />
          <div className="absolute -left-10 -bottom-10 h-40 w-40 rounded-full bg-black/15 dark:bg-orange-500/10 blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/25 dark:bg-white/10 text-white text-xs font-bold backdrop-blur-md border border-white/10">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Área do Cliente
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                {customerName ? `Bem-vindo(a), ${customerName}!` : 'Bem-vindo(a)!'}
              </h1>
              <p className="text-white/90 text-sm font-semibold mt-1">
                O que vamos pedir hoje?
              </p>
            </div>

            {favoriteCategory && (
              <div className="pt-2 flex items-center gap-2">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-black/30 dark:bg-amber-950/50 backdrop-blur-md border border-white/20 dark:border-amber-500/40 shadow-sm text-xs sm:text-sm font-bold text-white">
                  <span className="animate-heartbeat text-red-500 text-base">❤️</span>
                  <span>
                    Meu favorito: <span className="text-amber-300 font-black">{favoriteCategory}</span>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Destaque de Pedidos em Andamento ─────────────────────────── */}
        {activeOrders.length > 0 && (
          <div className="rounded-2xl border border-amber-400/70 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-slate-900 dark:to-slate-900/90 dark:border-amber-500/50 p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
                </span>
                <div>
                  <p className="font-black text-amber-950 dark:text-white text-sm">
                    Pedido #{activeOrders[0].orderNumber} em andamento
                  </p>
                  <p className="text-xs text-amber-900 dark:text-amber-300 font-medium">
                    Status: <strong className="font-black">{getOrderStatusLabel(activeOrders[0].status)}</strong>
                  </p>
                </div>
              </div>

              <Link
                href={`/pedido/${activeOrders[0].orderId}`}
                className="inline-flex items-center gap-1 text-xs font-black text-gray-950 bg-amber-400 hover:bg-amber-300 active:bg-amber-500 px-3.5 py-2 rounded-xl transition shadow-sm border border-amber-300/70"
              >
                Acompanhar ao vivo
                <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </Link>
            </div>
          </div>
        )}

        {/* ── Conteúdo / Lista de Histórico ────────────────────────────── */}
        {orders.length === 0 ? (
          <div className="text-center py-12 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-400 dark:text-gray-300">
              <Package className="w-7 h-7" />
            </div>
            <h3 className="font-black text-gray-950 dark:text-white text-base">
              Você ainda não fez nenhum pedido
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 max-w-sm mx-auto font-medium">
              Quando você realizar um pedido, ele aparecerá aqui com rastreamento e opção de pedir novamente em 1 clique!
            </p>
            <Link href="/" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-gray-950 font-black text-xs mt-5 shadow-sm">
              Ver Cardápio Completo
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Filtros em Abas com Contadores */}
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {filterTabs.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => {
                    setFilter(tab.key)
                    setVisibleCount(5) // Reseta o limite ao mudar de filtro
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-black transition-all cursor-pointer ${
                    filter === tab.key
                      ? 'bg-amber-400 text-gray-950 shadow-sm border border-amber-300/80'
                      : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-slate-800 dark:bg-slate-900 dark:text-gray-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      filter === tab.key
                        ? 'bg-black/15 text-gray-950'
                        : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Mensagem vazia para o filtro selecionado */}
            {filteredOrders.length === 0 && (
              <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 py-10 text-center text-xs text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-900">
                Nenhum pedido encontrado nesta categoria.
              </div>
            )}

            {/* Lista Enxuta de Pedidos (evita lista gigante) */}
            <div className="space-y-3">
              {visibleOrders.map((order, idx) => (
                <OrderHistoryCard
                  key={order.orderId}
                  order={order}
                  featured={idx === 0 && filter === 'todos'}
                  onReorder={handleReorder}
                  isReordering={reorderingId === order.orderId}
                />
              ))}
            </div>

            {/* Botão para carregar mais pedidos sem poluir a tela */}
            {hasMoreOrders && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 5)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-black text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-700 shadow-sm transition active:scale-95 cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                  <span>
                    Ver mais pedidos ({filteredOrders.length - visibleCount} restantes)
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

      </div>
    </PublicLayout>
  )
}
