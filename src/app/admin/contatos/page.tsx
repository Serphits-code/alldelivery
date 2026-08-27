'use client'

import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Clock3,
  DollarSign,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCcw,
  Search,
  ShoppingBag,
  Star,
  StickyNote,
  Users,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency, formatDate, formatPhone, getOrderStatusLabel, getPaymentMethodLabel } from '@/lib/utils'

type ContactSort = 'recent' | 'frequent' | 'spent'

interface ContactListItem {
  phoneKey: string
  name: string
  phone: string
  totalOrders: number
  orderCount: number
  totalSpent: number
  lastOrderAt: string
  daysSinceLastOrder: number
  favoriteCategory: string | null
  favoriteCategoryOrderCount: number
  hasNotes: boolean
  notesPreview: string | null
}

interface ContactsResponse {
  items: ContactListItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

interface ContactDetail {
  phoneKey: string
  name: string
  phone: string
  totalOrders: number
  orderCount: number
  canceledOrders: number
  totalSpent: number
  averageDeliveryMinutes: number | null
  favoriteCategory: string | null
  favoriteCategoryOrderCount: number
  notes: string | null
  displayNameOverride: string | null
  lastOrderAt: string
  addresses: Array<{
    address: string
    addressNumber: string | null
    reference: string | null
    type: string
    lastUsedAt: string
  }>
  orders: Array<{
    id: string
    orderNumber: number
    status: string
    type: string
    customerName: string
    customerPhone: string
    customerAddress: string | null
    addressNumber: string | null
    reference: string | null
    observations: string | null
    paymentMethod: string
    pixConfirmed: boolean
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    total: number
    createdAt: string
    preparedAt: string | null
    sentAt: string | null
    readyForPickupAt: string | null
    deliveredAt: string | null
    deliveryMinutes: number | null
    items: Array<{
      id: string
      quantity: number
      unitPrice: number
      totalPrice: number
      observations: string | null
      flavors: string[]
      productName: string
      categoryName: string | null
      extras: Array<{
        id: string
        quantity: number
        price: number
        name: string
      }>
      complements: Array<{
        id: string
        name: string
      }>
    }>
  }>
}

const sortOptions: Array<{ value: ContactSort; label: string }> = [
  { value: 'recent', label: 'Recentes' },
  { value: 'frequent', label: 'Mais frequentes' },
  { value: 'spent', label: 'Maior gasto' },
]

function getOrderTypeLabel(type: string) {
  const labels: Record<string, string> = {
    delivery: 'Entrega',
    retirada: 'Retirada',
    local: 'Local',
  }

  return labels[type] || type
}

function getOrderTypeColor(type: string) {
  const colors: Record<string, string> = {
    delivery: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
    retirada: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
    local: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  }

  return colors[type] || 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
}

function getStatusColor(status: string) {
  const colors: Record<string, string> = {
    novo: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    em_preparo: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
    em_rota: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    pronto_retirada: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
    entregue: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    cancelado: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  }

  return colors[status] || 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
}

function formatDuration(minutes: number | null) {
  if (minutes === null) return '-'
  return `${minutes} min`
}

export default function ContactsPage() {
  const [contacts, setContacts] = useState<ContactListItem[]>([])
  const [selectedPhoneKey, setSelectedPhoneKey] = useState<string | null>(null)
  const [detail, setDetail] = useState<ContactDetail | null>(null)
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null)
  const [notesDraft, setNotesDraft] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ContactSort>('recent')
  const [staleDays, setStaleDays] = useState('')
  const [hasNotes, setHasNotes] = useState(false)
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ total: 0, page: 1, pageSize: 20, totalPages: 1 })
  const [loadingList, setLoadingList] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [savingNotes, setSavingNotes] = useState(false)

  useEffect(() => {
    const timeout = setTimeout(() => {
      void fetchContacts()
    }, 250)

    return () => clearTimeout(timeout)
  }, [query, sort, staleDays, hasNotes, page])

  useEffect(() => {
    if (!selectedPhoneKey) {
      setDetail(null)
      setNotesDraft('')
      return
    }

    void fetchContactDetail(selectedPhoneKey)
  }, [selectedPhoneKey])

  async function fetchContacts() {
    setLoadingList(true)

    try {
      const searchParams = new URLSearchParams({
        page: String(page),
        pageSize: '20',
        sort,
      })

      if (query.trim()) searchParams.set('q', query.trim())
      if (staleDays.trim()) searchParams.set('staleDays', staleDays.trim())
      if (hasNotes) searchParams.set('hasNotes', 'true')

      const res = await fetch(`/api/admin/contacts?${searchParams.toString()}`)
      if (!res.ok) {
        throw new Error('Falha ao carregar contatos')
      }

      const data: ContactsResponse = await res.json()
      setContacts(data.items)
      setPagination({ total: data.total, page: data.page, pageSize: data.pageSize, totalPages: data.totalPages })
      setSelectedPhoneKey((current) => {
        if (data.items.length === 0) return null
        if (current && data.items.some((item) => item.phoneKey === current)) return current
        return data.items[0].phoneKey
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar contatos'
      toast.error(message)
      setContacts([])
      setPagination({ total: 0, page: 1, pageSize: 20, totalPages: 1 })
      setSelectedPhoneKey(null)
    } finally {
      setLoadingList(false)
    }
  }

  async function fetchContactDetail(phoneKey: string) {
    setLoadingDetail(true)

    try {
      const res = await fetch(`/api/admin/contacts/${encodeURIComponent(phoneKey)}`)
      if (!res.ok) {
        throw new Error('Falha ao carregar detalhes do contato')
      }

      const data: ContactDetail = await res.json()
      setDetail(data)
      setNotesDraft(data.notes || '')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao carregar detalhes do contato'
      toast.error(message)
      setDetail(null)
    } finally {
      setLoadingDetail(false)
    }
  }

  async function handleSaveNotes() {
    if (!selectedPhoneKey) return

    setSavingNotes(true)
    try {
      const res = await fetch(`/api/admin/contacts/${encodeURIComponent(selectedPhoneKey)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ notes: notesDraft }),
      })

      if (!res.ok) {
        throw new Error('Falha ao salvar observações')
      }

      toast.success('Observações atualizadas')
      await Promise.all([fetchContacts(), fetchContactDetail(selectedPhoneKey)])
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao salvar observações'
      toast.error(message)
    } finally {
      setSavingNotes(false)
    }
  }

  function resetFilters() {
    setQuery('')
    setSort('recent')
    setStaleDays('')
    setHasNotes(false)
    setPage(1)
  }

  return (
    <div className="flex flex-col gap-6 lg:h-[calc(100vh-8rem)] lg:min-h-0">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Contatos</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Histórico consolidado por cliente com pedidos, gasto total, endereços e observações internas.
          </p>
        </div>

        <button type="button" onClick={() => void fetchContacts()} className="btn-secondary">
          <RefreshCcw className="mr-2 h-4 w-4" /> Atualizar lista
        </button>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-6 lg:min-h-0 xl:grid-cols-[380px_minmax(0,1fr)]">
        <section className="flex flex-col gap-4 lg:min-h-0">
          <div className="card space-y-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setPage(1)
                  setQuery(e.target.value)
                }}
                placeholder="Buscar por nome ou telefone"
                className="input pl-9"
              />
            </div>

            <div className="space-y-2">
              <p className="label">Ordenar por</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {sortOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setPage(1)
                      setSort(option.value)
                    }}
                    className={`${option.value === sort ? 'btn-primary' : 'btn-secondary'} w-full justify-center`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
              <div>
                <label className="label">Sem pedido ha X dias</label>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={staleDays}
                  onChange={(e) => {
                    setPage(1)
                    setStaleDays(e.target.value)
                  }}
                  placeholder="Ex.: 30"
                  className="input"
                />
              </div>

              <label className="flex min-h-[50px] items-center justify-center gap-3 rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-200 md:self-end">
                <input
                  type="checkbox"
                  checked={hasNotes}
                  onChange={(e) => {
                    setPage(1)
                    setHasNotes(e.target.checked)
                  }}
                  className="rounded"
                />
                <span className="font-medium">Com observacao</span>
              </label>
            </div>

            <div className="flex flex-col gap-2 text-xs text-gray-500 dark:text-gray-400 sm:flex-row sm:items-center sm:justify-between">
              <span>{pagination.total} contatos encontrados</span>
              <button type="button" onClick={resetFilters} className="hover:text-primary-600">
                Limpar filtros
              </button>
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-4 lg:min-h-0">
            <div className="space-y-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
              {loadingList && (
                <div className="card text-sm text-gray-500 dark:text-gray-400">Carregando contatos...</div>
              )}

              {!loadingList && contacts.length === 0 && (
                <div className="card text-sm text-gray-500 dark:text-gray-400">
                  Nenhum contato encontrado com os filtros atuais.
                </div>
              )}

              {!loadingList && contacts.map((contact) => {
                const isActive = contact.phoneKey === selectedPhoneKey

                return (
                  <button
                    key={contact.phoneKey}
                    type="button"
                    onClick={() => setSelectedPhoneKey(contact.phoneKey)}
                    className={[
                      'card w-full text-left transition-colors',
                      isActive
                        ? 'border-primary-400 ring-1 ring-primary-300 dark:border-primary-600 dark:ring-primary-800'
                        : 'hover:border-gray-300 dark:hover:border-gray-600',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-gray-900 dark:text-white">{contact.name}</p>
                        <p className="mt-1 flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
                          <Phone className="h-3.5 w-3.5" />
                          {formatPhone(contact.phone)}
                        </p>
                      </div>
                      {contact.hasNotes && (
                        <span className="badge shrink-0 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                          Nota
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-gray-50 px-3 py-2 dark:bg-gray-800/80">
                        <p className="text-xs text-gray-500 dark:text-gray-400">Pedidos</p>
                        <p className="font-semibold text-gray-900 dark:text-white">{contact.totalOrders}</p>
                      </div>
                      <div className="rounded-xl bg-gray-50 px-3 py-2 dark:bg-gray-800/80">
                        <p className="text-xs text-gray-500 dark:text-gray-400">Gasto total</p>
                        <p className="font-semibold text-primary-600">{formatCurrency(contact.totalSpent)}</p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {contact.favoriteCategory && (
                        <span className="badge bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <Star className="mr-1 inline h-3 w-3" />
                          {contact.favoriteCategory} ({contact.favoriteCategoryOrderCount})
                        </span>
                      )}
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        Ultimo pedido: {formatDate(contact.lastOrderAt)}
                      </span>
                    </div>

                    {contact.notesPreview && (
                      <p className="mt-2 line-clamp-2 text-xs text-amber-700 dark:text-amber-300">
                        {contact.notesPreview}
                      </p>
                    )}

                    {contact.daysSinceLastOrder > 0 && (
                      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                        Sem pedido ha {contact.daysSinceLastOrder} dia(s)
                      </p>
                    )}
                  </button>
                )
              })}
            </div>

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm dark:border-gray-700 dark:bg-gray-900">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                  className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Anterior
                </button>
                <span className="text-gray-600 dark:text-gray-300">
                  Pagina {pagination.page} de {pagination.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))}
                  disabled={page >= pagination.totalPages}
                  className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Proxima
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          {loadingDetail && (
            <div className="card text-sm text-gray-500 dark:text-gray-400">Carregando detalhes do contato...</div>
          )}

          {!loadingDetail && !detail && (
            <div className="card py-10 text-center text-gray-500 dark:text-gray-400">
              Selecione um contato para visualizar o resumo completo.
            </div>
          )}

          {!loadingDetail && detail && (
            <>
              <div className="card">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">{detail.name}</h2>
                    <p className="mt-1 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                      <Phone className="h-4 w-4" />
                      {formatPhone(detail.phone)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {detail.favoriteCategory && (
                      <span className="badge bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Categoria favorita: {detail.favoriteCategory} ({detail.favoriteCategoryOrderCount})
                      </span>
                    )}
                    <span className="badge bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                      Ultimo pedido: {formatDate(detail.lastOrderAt)}
                    </span>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
                  <div className="rounded-2xl bg-gray-50 p-4 dark:bg-gray-800/80">
                    <p className="text-xs text-gray-500 dark:text-gray-400">Pedidos totais</p>
                    <p className="mt-2 flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white">
                      <Users className="h-5 w-5 text-primary-600" />
                      {detail.totalOrders}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-gray-50 p-4 dark:bg-gray-800/80">
                    <p className="text-xs text-gray-500 dark:text-gray-400">Gasto total</p>
                    <p className="mt-2 flex items-center gap-2 text-xl font-bold text-primary-600">
                      <DollarSign className="h-5 w-5" />
                      {formatCurrency(detail.totalSpent)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-gray-50 p-4 dark:bg-gray-800/80">
                    <p className="text-xs text-gray-500 dark:text-gray-400">Media de entrega</p>
                    <p className="mt-2 flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white">
                      <Clock3 className="h-5 w-5 text-primary-600" />
                      {formatDuration(detail.averageDeliveryMinutes)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-gray-50 p-4 dark:bg-gray-800/80">
                    <p className="text-xs text-gray-500 dark:text-gray-400">Cancelados</p>
                    <p className="mt-2 text-xl font-bold text-red-500">{detail.canceledOrders}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="card">
                  <div className="mb-4 flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4 text-primary-600" />
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Pedidos do cliente</h3>
                  </div>

                  <div className="space-y-3">
                    {detail.orders.map((order) => {
                      const expanded = expandedOrderId === order.id

                      return (
                        <div key={order.id} className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900/60">
                          <button
                            type="button"
                            onClick={() => setExpandedOrderId(expanded ? null : order.id)}
                            className="flex w-full items-start justify-between gap-3 text-left"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-gray-900 dark:text-white">#{order.orderNumber}</span>
                                <span className={`badge ${getStatusColor(order.status)}`}>{getOrderStatusLabel(order.status)}</span>
                                <span className={`badge ${getOrderTypeColor(order.type)}`}>{getOrderTypeLabel(order.type)}</span>
                              </div>
                              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">Pedido em {formatDate(order.createdAt)}</p>
                              {order.customerAddress && (
                                <p className="mt-1 flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
                                  <MapPin className="h-3.5 w-3.5" />
                                  {order.customerAddress}{order.addressNumber ? `, ${order.addressNumber}` : ''}
                                </p>
                              )}
                            </div>

                            <div className="text-right">
                              <p className="text-lg font-bold text-primary-600">{formatCurrency(order.total)}</p>
                              <p className="text-xs text-gray-500 dark:text-gray-400">Tempo: {formatDuration(order.deliveryMinutes)}</p>
                              <span className="mt-2 inline-flex text-gray-400">
                                {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                              </span>
                            </div>
                          </button>

                          {expanded && (
                            <div className="mt-4 space-y-4 border-t border-gray-100 pt-4 dark:border-gray-800">
                              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                                <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/80">
                                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Pagamento</p>
                                  <p className="mt-1 text-sm text-gray-900 dark:text-white">{getPaymentMethodLabel(order.paymentMethod)}</p>
                                  {order.changeFor && (
                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                      Troco para {formatCurrency(order.changeFor)}
                                    </p>
                                  )}
                                  {order.paymentMethod === 'pix' && (
                                    <p className={`mt-1 text-xs ${order.pixConfirmed ? 'text-green-500' : 'text-red-500'}`}>
                                      {order.pixConfirmed ? 'PIX confirmado' : 'PIX pendente'}
                                    </p>
                                  )}
                                </div>

                                <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/80">
                                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Financeiro</p>
                                  <div className="mt-2 space-y-1 text-sm text-gray-600 dark:text-gray-300">
                                    <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(order.subtotal)}</span></div>
                                    <div className="flex justify-between"><span>Entrega</span><span>{formatCurrency(order.deliveryFee)}</span></div>
                                    <div className="flex justify-between font-semibold text-gray-900 dark:text-white"><span>Total</span><span>{formatCurrency(order.total)}</span></div>
                                  </div>
                                </div>
                              </div>

                              {order.reference && (
                                <div className="rounded-xl border border-dashed border-gray-200 p-3 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
                                  <span className="font-medium text-gray-900 dark:text-white">Referencia:</span> {order.reference}
                                </div>
                              )}

                              {order.observations && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-300">
                                  <span className="font-medium">Observacoes do pedido:</span> {order.observations}
                                </div>
                              )}

                              <div>
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Itens</p>
                                <div className="space-y-3">
                                  {order.items.map((item) => (
                                    <div key={item.id} className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                                      <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                          <p className="font-medium text-gray-900 dark:text-white">
                                            {item.quantity}x {item.productName}
                                          </p>
                                          <p className="text-sm text-gray-500 dark:text-gray-400">
                                            {item.categoryName || 'Sem categoria'}
                                          </p>
                                        </div>
                                        <p className="font-semibold text-gray-900 dark:text-white">{formatCurrency(item.totalPrice)}</p>
                                      </div>

                                      {item.flavors.length > 0 && (
                                        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                                          Sabores: {item.flavors.join(', ')}
                                        </p>
                                      )}

                                      {item.extras.length > 0 && (
                                        <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                                          <p className="font-medium text-gray-900 dark:text-white">Adicionais</p>
                                          <ul className="mt-1 space-y-1">
                                            {item.extras.map((extra) => (
                                              <li key={extra.id}>
                                                + {extra.quantity}x {extra.name} ({formatCurrency(extra.price)})
                                              </li>
                                            ))}
                                          </ul>
                                        </div>
                                      )}

                                      {item.complements.length > 0 && (
                                        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                                          Complementos: {item.complements.map((complement) => complement.name).join(', ')}
                                        </p>
                                      )}

                                      {item.observations && (
                                        <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
                                          Observacoes do item: {item.observations}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="card">
                    <div className="mb-3 flex items-center gap-2">
                      <StickyNote className="h-4 w-4 text-primary-600" />
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Observacoes internas</h3>
                    </div>

                    <textarea
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      className="input min-h-32"
                      placeholder="Anote preferencia de atendimento, restricoes, observacoes de entrega ou qualquer contexto util para a equipe."
                    />

                    <div className="mt-3 flex justify-end">
                      <button type="button" onClick={handleSaveNotes} className="btn-primary" disabled={savingNotes}>
                        <MessageSquare className="mr-2 h-4 w-4" />
                        {savingNotes ? 'Salvando...' : 'Salvar observacoes'}
                      </button>
                    </div>
                  </div>

                  <div className="card">
                    <div className="mb-3 flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-primary-600" />
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Enderecos cadastrados</h3>
                    </div>

                    <div className="space-y-3">
                      {detail.addresses.length === 0 && (
                        <p className="text-sm text-gray-500 dark:text-gray-400">Nenhum endereco encontrado para este contato.</p>
                      )}

                      {detail.addresses.map((address, index) => (
                        <div key={`${address.address}-${index}`} className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`badge ${getOrderTypeColor(address.type)}`}>{getOrderTypeLabel(address.type)}</span>
                            <span className="text-xs text-gray-500 dark:text-gray-400">Ultimo uso em {formatDate(address.lastUsedAt)}</span>
                          </div>
                          <p className="mt-2 font-medium text-gray-900 dark:text-white">
                            {address.address}{address.addressNumber ? `, ${address.addressNumber}` : ''}
                          </p>
                          {address.reference && (
                            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Referencia: {address.reference}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}