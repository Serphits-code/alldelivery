'use client'

import { useEffect, useState, useCallback, useRef, type ReactNode } from 'react'
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useRouter } from 'next/navigation'
import { formatCurrency, formatDate, formatPhone, getOrderStatusLabel, getPaymentMethodLabel } from '@/lib/utils'
import { formatOrderAddress } from '@/lib/order-address'
import { Phone, MapPin, Clock, X, ToggleLeft, ToggleRight, AlertTriangle, Truck, PackageCheck, Hash, CheckCircle2, Store, Lock, Search, Edit2, Printer, Plus, Minus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

interface OrderItem {
  id: string
  quantity: number
  totalPrice: number
  observations: string | null
  flavors: string | null
  product: { name: string }
  extras: { quantity: number; price: number; extra: { name: string } }[]
  complements: { complement: { name: string } }[]
}

interface Order {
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
  comandaId: string | null
  comanda: { number: number } | null
  driverId: string | null
  driver: { id: string; name: string } | null
  userId?: string | null
  user?: { id: string; name: string } | null
  preparedAt: string | null
  sentAt: string | null
  readyForPickupAt: string | null
  deliveredAt: string | null
  createdAt: string
  items: OrderItem[]
}

const columns = [
  { key: 'novo', label: 'Novos Pedidos', color: 'border-blue-500' },
  { key: 'em_preparo', label: 'Em Preparo', color: 'border-yellow-500' },
  { key: 'em_rota', label: 'Em Rota', color: 'border-purple-500' },
  { key: 'entregue', label: 'Entregues', color: 'border-green-500' },
] as const

const pickupDrop = { key: 'pronto_retirada', label: 'Balcão', color: 'border-orange-500' } as const

const comandaDrop = { key: 'comanda', label: 'Comanda', color: 'border-indigo-500' } as const

type Column = (typeof columns)[number]
type ColumnKey = Column['key']
type StatusDropKey = ColumnKey | typeof pickupDrop.key | typeof comandaDrop.key

function isDropStatus(value: string | null): value is StatusDropKey {
  return value !== null && (columns.some((column) => column.key === value) || value === pickupDrop.key || value === comandaDrop.key)
}

function formatElapsed(start: string | null | undefined, end?: string | null) {
  if (!start) return null
  const startTime = new Date(start).getTime()
  const endTime = end ? new Date(end).getTime() : Date.now()
  const diffMs = Math.max(0, endTime - startTime)
  const minutes = Math.floor(diffMs / 60000)

  if (minutes < 1) return '<1min'
  if (minutes < 60) return `${minutes}min`

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? `${hours}h ${rest}min` : `${hours}h`
}

function getStageTimer(order: Order) {
  if (order.status === 'novo') return `Novo há ${formatElapsed(order.createdAt)}`
  if (order.status === 'em_preparo') return `Preparo há ${formatElapsed(order.preparedAt || order.createdAt)}`
  if (order.status === 'em_rota') return `Em rota há ${formatElapsed(order.sentAt || order.preparedAt || order.createdAt)}`
  if (order.status === 'pronto_retirada') return `No balcão há ${formatElapsed(order.readyForPickupAt || order.preparedAt || order.createdAt)}`
  if (order.status === 'entregue') {
    const total = formatElapsed(order.createdAt, order.deliveredAt)
    const route = formatElapsed(order.sentAt, order.deliveredAt)
    return route ? `Rota ${route} | total ${total}` : `Entregue em ${total}`
  }
  return `Atualizado há ${formatElapsed(order.createdAt)}`
}

function getStageChips(order: Order) {
  const chips: { label: string; value: string }[] = []
  const newEnd = order.preparedAt || order.sentAt || order.readyForPickupAt || order.deliveredAt || null
  const newElapsed = formatElapsed(order.createdAt, newEnd)
  if (newElapsed) chips.push({ label: 'Novo', value: newElapsed })

  const prepEnd = order.readyForPickupAt || order.sentAt || order.deliveredAt || null
  const prepElapsed = formatElapsed(order.preparedAt, prepEnd)
  if (prepElapsed) chips.push({ label: 'Preparo', value: prepElapsed })

  const routeElapsed = formatElapsed(order.sentAt, order.deliveredAt || null)
  if (routeElapsed) chips.push({ label: 'Rota', value: routeElapsed })

  const pickupElapsed = formatElapsed(order.readyForPickupAt, null)
  if (pickupElapsed) chips.push({ label: 'Balcão', value: pickupElapsed })

  return chips
}

interface KanbanColumnProps {
  column: Column
  orders: Order[]
  isOver: boolean
  hasActiveDrag: boolean
  children: ReactNode
}

interface PickupShelfProps {
  orders: Order[]
  isOver: boolean
  hasActiveDrag: boolean
  children: ReactNode
}

function PickupShelf({ orders, isOver, hasActiveDrag, children }: PickupShelfProps) {
  const { setNodeRef } = useDroppable({ id: pickupDrop.key })

  return (
    <div
      ref={setNodeRef}
      className={`mt-4 rounded-xl p-4 transition-colors duration-150 ${
        isOver ? 'bg-orange-50 dark:bg-orange-900/20 ring-2 ring-orange-300' : 'bg-gray-50 dark:bg-gray-800/50'
      }`}
    >
      <div className={`border-b-2 ${pickupDrop.color} pb-3 mb-4`}>
        <h2 className="font-bold text-gray-800 dark:text-gray-100 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-orange-500" />
            {pickupDrop.label} - Prontos para Retirada
          </span>
          <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-0.5 rounded-full">
            {orders.length}
          </span>
        </h2>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1">
        {children}

        {orders.length === 0 && (
          <div className={`min-h-28 min-w-full rounded-lg border border-dashed flex items-center justify-center text-sm transition-colors ${
            isOver
              ? 'border-orange-300 text-orange-500 dark:border-orange-700'
              : 'border-gray-200 text-gray-400 dark:border-gray-700'
          }`}>
            {isOver ? 'Soltar no balcão' : 'Nenhum pedido pronto para retirada'}
          </div>
        )}
        {orders.length > 0 && hasActiveDrag && isOver && (
          <div className="min-w-[280px] border-2 border-dashed border-orange-300 rounded-lg flex items-center justify-center text-orange-500 text-sm">
            Soltar no balcão
          </div>
        )}
      </div>
    </div>
  )
}

interface ComandaShelfProps {
  orders: Order[]
  isOver: boolean
  hasActiveDrag: boolean
  children: ReactNode
}

function ComandaShelf({ orders, isOver, hasActiveDrag, children }: ComandaShelfProps) {
  const { setNodeRef } = useDroppable({ id: comandaDrop.key })

  return (
    <div
      ref={setNodeRef}
      className={`mt-4 rounded-xl p-4 transition-colors duration-150 ${
        isOver ? 'bg-indigo-50 dark:bg-indigo-900/20 ring-2 ring-indigo-300' : 'bg-gray-50 dark:bg-gray-800/50'
      }`}
    >
      <div className={`border-b-2 ${comandaDrop.color} pb-3 mb-4`}>
        <h2 className="font-bold text-gray-800 dark:text-gray-100 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Hash className="h-4 w-4 text-indigo-500" />
            {comandaDrop.label} - Pedidos em Comanda / Mesa
          </span>
          <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-0.5 rounded-full">
            {orders.length}
          </span>
        </h2>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1">
        {children}

        {orders.length === 0 && (
          <div className={`min-h-28 min-w-full rounded-lg border border-dashed flex items-center justify-center text-sm transition-colors ${
            isOver
              ? 'border-indigo-300 text-indigo-500 dark:border-indigo-700'
              : 'border-gray-200 text-gray-400 dark:border-gray-700'
          }`}>
            {isOver ? 'Soltar na comanda' : 'Nenhum pedido na comanda local'}
          </div>
        )}
        {orders.length > 0 && hasActiveDrag && isOver && (
          <div className="min-w-[280px] border-2 border-dashed border-indigo-300 rounded-lg flex items-center justify-center text-indigo-500 text-sm">
            Soltar na comanda
          </div>
        )}
      </div>
    </div>
  )
}

function KanbanColumn({ column, orders, isOver, hasActiveDrag, children }: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({ id: column.key })

  return (
    <div
      ref={setNodeRef}
      className={`rounded-xl p-4 transition-colors duration-150 ${
        isOver ? 'bg-blue-50 dark:bg-blue-900/20 ring-2 ring-blue-300' : 'bg-gray-50 dark:bg-gray-800/50'
      }`}
    >
      <div className={`border-b-2 ${column.color} pb-3 mb-4`}>
        <h2 className="font-bold text-gray-800 dark:text-gray-100 flex items-center justify-between">
          {column.label}
          <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-0.5 rounded-full">
            {orders.length}
          </span>
        </h2>
      </div>

      <div className="space-y-3 max-h-[calc(100vh-220px)] overflow-y-auto">
        {children}

        {orders.length === 0 && (
          <p className={`text-center text-sm py-8 transition-colors ${
            isOver ? 'text-blue-400' : 'text-gray-400'
          }`}>
            {isOver ? '↓ Soltar aqui' : 'Nenhum pedido'}
          </p>
        )}
        {orders.length > 0 && hasActiveDrag && isOver && (
          <div className="border-2 border-dashed border-blue-300 rounded-lg h-16 flex items-center justify-center text-blue-400 text-sm">
            ↓ Soltar aqui
          </div>
        )}
      </div>
    </div>
  )
}

interface OrderCardProps {
  order: Order
  onCancel: (orderId: string) => void
  onOpenWhatsapp: (phone: string) => void
  onUpdateStatus?: (orderId: string, newStatus: string) => void
  onEdit?: (order: Order) => void
  onPrint?: (order: Order) => void
}

function OrderCard({ order, onCancel, onOpenWhatsapp, onUpdateStatus, onEdit, onPrint }: OrderCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: order.id,
    disabled: order.status === 'entregue',
    data: {
      status: order.status,
    },
  })

  const stageChips = getStageChips(order)
  const orderAddress = formatOrderAddress(order.customerAddress, order.addressNumber)

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        zIndex: isDragging ? 20 : undefined,
      }}
      className={`bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 p-4 shadow-sm select-none transition-[opacity,transform] duration-150 ${
        isDragging ? 'opacity-40 scale-95 shadow-lg' : 'opacity-100'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-bold text-gray-900 dark:text-white">#{order.orderNumber}</span>
        <div className="flex items-center gap-1 flex-wrap justify-end">
          {order.type !== 'local' && (
            <span className={`badge text-xs ${
              order.paymentMethod === 'pix' ? ((order.pixConfirmed || order.status === 'entregue' || order.status === 'pronto_retirada') ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400' : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 animate-pulse') :
              order.paymentMethod === 'dinheiro' ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400' :
              'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400'
            }`}>
              {order.paymentMethod === 'pix' && !order.pixConfirmed && !['entregue', 'pronto_retirada'].includes(order.status) && 'PIX ⏳'}
              {order.paymentMethod === 'pix' && (order.pixConfirmed || ['entregue', 'pronto_retirada'].includes(order.status)) && 'PIX'}
              {order.paymentMethod === 'dinheiro' && '💵 Dinheiro'}
              {order.paymentMethod === 'cartao_credito' && '💳 Crédito'}
              {order.paymentMethod === 'cartao_debito' && '💳 Débito'}
            </span>
          )}
          {order.type === 'local' && (
            <span className="badge bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400">Local</span>
          )}
          {order.type === 'retirada' && (
            <span className="badge bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400">📦 Retirada</span>
          )}
          {order.comanda && (
            <span className="badge bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-400">
              Mesa #{order.comanda.number}
            </span>
          )}
          {order.user && (
            <span className="badge bg-teal-100 dark:bg-teal-900/30 text-teal-800 dark:text-teal-400">
              👤 {order.user.name}
            </span>
          )}
        </div>
      </div>

      {order.paymentMethod === 'dinheiro' && order.changeFor && order.changeFor > order.total && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-1.5 mb-2 text-xs">
          <span className="text-amber-700 dark:text-amber-400">Troco para {formatCurrency(order.changeFor)}</span>
          <span className="font-bold text-amber-900 dark:text-amber-300 ml-1">
            → Dar {formatCurrency(order.changeFor - order.total)} de troco
          </span>
        </div>
      )}

      <p className="font-medium text-sm text-gray-900 dark:text-white">{order.customerName}</p>
      {order.customerPhone && (
        <button
          onClick={() => onOpenWhatsapp(order.customerPhone)}
          className="text-xs text-green-600 hover:underline flex items-center gap-1"
        >
          <Phone className="w-3 h-3" />
          {formatPhone(order.customerPhone)}
        </button>
      )}
      {(orderAddress || (order.reference && !order.reference.startsWith('OFFLINE-'))) && (
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-start gap-1">
          <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0" />
          <span>
            {orderAddress}
            {order.reference && !order.reference.startsWith('OFFLINE-') && (
              <span className="block text-gray-400 dark:text-gray-500">Ref: {order.reference}</span>
            )}
          </span>
        </p>
      )}
      {order.observations && order.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim() && (
        <p className="text-xs text-gray-500 dark:text-gray-400 italic mt-1">
          Obs: {order.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim()}
        </p>
      )}

      <div className="mt-3 pt-3 border-t dark:border-gray-700 space-y-1">
        {order.items.map((item) => (
          <div key={item.id} className="text-xs flex justify-between items-start gap-2">
            <div className="flex-1">
              <span className="text-gray-800 dark:text-gray-200">
                {item.quantity}x {item.product.name}
              </span>
              {item.flavors && (() => {
                try {
                  const fl = JSON.parse(item.flavors)
                  return fl.length > 0 ? (
                    <span className="text-purple-600 dark:text-purple-400 block ml-3">
                      Sabores: {fl.join(', ')}
                    </span>
                  ) : null
                } catch {
                  return null
                }
              })()}
              {item.extras.map((extra, index) => (
                <span key={index} className="text-gray-500 dark:text-gray-400 block ml-3">
                  + {extra.quantity}x {extra.extra.name}
                </span>
              ))}
              {item.complements && item.complements.length > 0 && (
                <span className="text-teal-600 dark:text-teal-400 block ml-3">
                  🧩 {item.complements.map((complement) => complement.complement.name).join(', ')}
                </span>
              )}
              {item.observations && (
                <span className="text-gray-400 dark:text-gray-500 block ml-3 italic">
                  {item.observations}
                </span>
              )}
            </div>
            <span className="text-gray-600 dark:text-gray-300 font-medium whitespace-nowrap">
              {formatCurrency(item.totalPrice)}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-3 pt-3 border-t dark:border-gray-700 text-xs space-y-0.5">
        <div className="flex justify-between text-gray-500 dark:text-gray-400">
          <span>Subtotal</span>
          <span>{formatCurrency(order.subtotal)}</span>
        </div>
        {order.deliveryFee > 0 && (
          <div className="flex justify-between text-gray-500 dark:text-gray-400">
            <span>Entrega</span>
            <span>{formatCurrency(order.deliveryFee)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-gray-900 dark:text-white text-sm">
          <span>Total</span>
          <span>{formatCurrency(order.total)}</span>
        </div>
      </div>

      <p className="text-xs text-gray-400 dark:text-gray-500 mt-2 flex items-center gap-1">
        <Clock className="w-3 h-3" />
        {getStageTimer(order)}
      </p>
      <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
        Criado {formatDate(order.createdAt)}
      </p>
      {stageChips.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
          {stageChips.map((chip) => (
            <span key={chip.label} className="rounded-full bg-gray-100 px-2 py-0.5 dark:bg-gray-800">
              {chip.label}: {chip.value}
            </span>
          ))}
        </div>
      )}
      {order.status === 'em_rota' && (
        <p className={`mt-2 flex items-center gap-1 text-xs ${order.driver ? 'text-purple-600 dark:text-purple-400' : 'text-amber-600 dark:text-amber-400'}`}>
          <Truck className="h-3.5 w-3.5" />
          {order.driver ? `Na bag de ${order.driver.name}` : 'Aguardando entregador pegar na bag'}
        </p>
      )}

      {/* Botões de Ação por Tipo de Pedido */}
      {(() => {
        let actionButton = null
        if (order.status === 'novo') {
          actionButton = (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onUpdateStatus?.(order.id, 'em_preparo')
              }}
              className="flex-1 py-1.5 px-3 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
              title="Iniciar preparo do pedido"
            >
              <span>▶️ Iniciar Preparo</span>
            </button>
          )
        } else if (order.status === 'em_preparo') {
          if (order.type === 'delivery') {
            actionButton = (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onUpdateStatus?.(order.id, 'em_rota')
                }}
                className="flex-1 py-1.5 px-3 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
                title="Despachar pedido para rota de entrega"
              >
                <Truck className="w-4 h-4 text-white" />
                <span>Despachar p/ Rota</span>
              </button>
            )
          } else if (order.type === 'retirada') {
            actionButton = (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onUpdateStatus?.(order.id, 'pronto_retirada')
                }}
                className="flex-1 py-1.5 px-3 bg-orange-600 hover:bg-orange-700 text-white font-extrabold rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
                title="Mover pedido para o Balcão pronto para retirada"
              >
                <PackageCheck className="w-4 h-4 text-white" />
                <span>Pronto p/ Retirada</span>
              </button>
            )
          } else {
            // Pedido rápido / local / mesa -> vai direto para entregue
            actionButton = (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onUpdateStatus?.(order.id, 'entregue')
                }}
                className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
                title="Concluir pedido e marcar como entregue"
              >
                <CheckCircle2 className="w-4 h-4 text-white" />
                <span>Concluir e Entregar</span>
              </button>
            )
          }
        } else if (order.status === 'pronto_retirada' || order.status === 'em_rota') {
          actionButton = (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onUpdateStatus?.(order.id, 'entregue')
              }}
              className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
              title="Concluir pedido e marcar como entregue"
            >
              <CheckCircle2 className="w-4 h-4 text-white" />
              <span>Concluir e Entregar</span>
            </button>
          )
        }

        return (
          <div className="mt-3 pt-3 border-t dark:border-gray-700 flex items-center justify-between gap-2">
            {actionButton}
            {order.status !== 'entregue' && (
              <span
                {...attributes}
                {...listeners}
                className="p-1.5 text-xs text-gray-400 dark:text-gray-500 select-none cursor-grab active:cursor-grabbing touch-none hover:text-gray-200"
                title="Ou arraste para mudar o status"
              >
                ⠿
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onPrint?.(order)
              }}
              className="p-1.5 text-gray-400 hover:text-indigo-500 dark:hover:text-indigo-400 transition-colors ml-auto"
              title="Imprimir cupom térmico"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onEdit?.(order)
              }}
              className="p-1.5 text-gray-400 hover:text-amber-500 dark:hover:text-amber-400 transition-colors"
              title="Editar pedido"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => onCancel(order.id)}
              className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
              title="Cancelar pedido"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )
      })()}
    </div>
  )
}


export default function OrdersKanbanPage() {
  const router = useRouter()
  const [orders, setOrders] = useState<Order[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [deliveryOpen, setDeliveryOpen] = useState(false)
  const [houseOpen, setHouseOpen] = useState(true)
  const [showCashierModal, setShowCashierModal] = useState(false)
  const [isClosingCashier, setIsClosingCashier] = useState(false)

  // Modais de Edição e Impressão
  const [editingOrder, setEditingOrder] = useState<Order | null>(null)
  const [editFormData, setEditFormData] = useState({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    addressNumber: '',
    reference: '',
    observations: '',
    paymentMethod: 'dinheiro',
    changeFor: '',
    status: 'novo',
  })
  const [editItems, setEditItems] = useState<any[]>([])
  const [catalogProducts, setCatalogProducts] = useState<any[]>([])
  const [selectedAddProductId, setSelectedAddProductId] = useState<string>('')
  const [addQty, setAddQty] = useState<number>(1)
  const [addSelectedFlavors, setAddSelectedFlavors] = useState<string[]>([])
  const [addSelectedExtras, setAddSelectedExtras] = useState<any[]>([])
  const [addObservations, setAddObservations] = useState<string>('')
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [printingOrder, setPrintingOrder] = useState<Order | null>(null)

  // Drag state
  const [draggingId,  setDraggingId]  = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<string | null>(null)
  const dragSourceStatus = useRef<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    })
  )

  const fetchOrders = useCallback(async () => {
    try {
      const [ordersRes, settingsRes, houseRes] = await Promise.all([
        fetch('/api/admin/orders'),
        fetch('/api/admin/settings'),
        fetch('/api/admin/settings/house'),
      ])
      if (ordersRes.ok) setOrders(await ordersRes.json())
      if (settingsRes.ok) {
        const settings = await settingsRes.json()
        setDeliveryOpen(settings.delivery_enabled === 'true')
      }
      if (houseRes.ok) {
        const hData = await houseRes.json()
        setHouseOpen(hData.enabled !== false)
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchOrders()
    let es: EventSource | null = null
    try {
      es = new EventSource('/api/admin/orders/events')
      es.addEventListener('order_status_changed', () => {
        fetchOrders()
      })
      es.addEventListener('comanda_updated', () => {
        fetchOrders()
      })
      es.addEventListener('comanda_closed', () => {
        fetchOrders()
      })
      es.addEventListener('cashier_closed', () => {
        fetchOrders()
      })
      es.addEventListener('delivery_status_changed', (e: MessageEvent) => {
        try {
          const d = JSON.parse(e.data)
          if (typeof d.enabled !== 'undefined') setDeliveryOpen(Boolean(d.enabled))
        } catch {}
      })
      es.addEventListener('house_status_changed', (e: MessageEvent) => {
        try {
          const d = JSON.parse(e.data)
          if (typeof d.enabled !== 'undefined') setHouseOpen(Boolean(d.enabled))
        } catch {}
      })
    } catch {}

    const interval = setInterval(fetchOrders, 6000)
    return () => {
      clearInterval(interval)
      es?.close()
    }
  }, [fetchOrders])

  const updateStatus = async (orderId: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      if (res.ok) {
        toast.success(`Status atualizado para ${getOrderStatusLabel(newStatus)}`)
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao atualizar status')
    }
  }

  const cancelOrder = async (orderId: string) => {
    if (!confirm('Tem certeza que deseja cancelar este pedido?')) return
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelado' }),
      })
      if (res.ok) {
        toast.success('Pedido cancelado')
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao cancelar pedido')
    }
  }

  const toggleDelivery = async () => {
    const nextState = !deliveryOpen
    try {
      const res = await fetch('/api/admin/settings/delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextState }),
      })
      if (res.ok) {
        setDeliveryOpen(nextState)
        toast.success(
          nextState
            ? 'Delivery aberto no site para novos pedidos'
            : 'Delivery fechado no site (pedidos locais e comanda continuam normais)'
        )
      }
    } catch {
      toast.error('Erro ao alterar status do delivery')
    }
  }

  const toggleHouse = async () => {
    const nextState = !houseOpen
    try {
      const res = await fetch('/api/admin/settings/house', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextState }),
      })
      if (res.ok) {
        setHouseOpen(nextState)
        toast.success(
          nextState
            ? 'Casa aberta para atendimento presencial'
            : 'Casa fechada para atendimento presencial'
        )
      }
    } catch {
      toast.error('Erro ao alterar status da casa')
    }
  }

  const confirmCloseCashier = async () => {
    setIsClosingCashier(true)
    try {
      const res = await fetch('/api/admin/cashier/close', {
        method: 'POST',
      })
      if (res.ok) {
        setShowCashierModal(false)
        toast.success('Fechamento de caixa processado! Kanban limpo.')
        fetchOrders()
      } else {
        toast.error('Erro ao processar fechamento de caixa')
      }
    } catch {
      toast.error('Erro ao processar fechamento de caixa')
    } finally {
      setIsClosingCashier(false)
    }
  }

  const confirmPix = async (orderId: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/pix`, { method: 'PATCH' })
      if (res.ok) {
        toast.success('PIX confirmado')
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao confirmar PIX')
    }
  }

  // ── Drag & Drop ──────────────────────────────────────────────────────────
  const resetDragState = () => {
    setDraggingId(null)
    setDragOverCol(null)
    dragSourceStatus.current = null
  }

  const handleDragStart = (event: DragStartEvent) => {
    setDraggingId(String(event.active.id))
    dragSourceStatus.current = typeof event.active.data.current?.status === 'string'
      ? event.active.data.current.status
      : null
  }

  const handleDragOver = (event: DragOverEvent) => {
    const overId = event.over ? String(event.over.id) : null
    setDragOverCol(isDropStatus(overId) ? overId : null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const orderId = String(event.active.id)
    const nextStatus = event.over ? String(event.over.id) : null
    const sourceStatus = dragSourceStatus.current
    resetDragState()

    if (!isDropStatus(nextStatus) || !sourceStatus || sourceStatus === nextStatus) return

    const movedOrder = orders.find((order) => order.id === orderId)
    if (!movedOrder) return

    if (movedOrder.type === 'retirada' && nextStatus === 'em_rota') {
      toast.error('Pedidos de retirada não vão para rota de entrega')
      return
    }

    if (movedOrder.type === 'retirada' && sourceStatus !== pickupDrop.key && nextStatus === 'entregue') {
      toast.error('Pedidos de retirada devem ir primeiro para o Balcão')
      return
    }

    if (movedOrder.type !== 'retirada' && nextStatus === pickupDrop.key) {
      toast.error('O Balcão é apenas para pedidos de retirada')
      return
    }

    if (movedOrder.type === 'local' && !['em_preparo', comandaDrop.key].includes(nextStatus)) {
      toast.error('Pedidos de comanda locais devem ser mantidos em Preparo ou movidos para o quadro Comanda')
      return
    }

    if (movedOrder.type !== 'local' && nextStatus === comandaDrop.key) {
      toast.error('O quadro Comanda é apenas para pedidos locais de comanda')
      return
    }

    // Optimistic update
    setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: nextStatus } : o))
    updateStatus(orderId, nextStatus)
  }

  const fetchCatalogProducts = async () => {
    try {
      const res = await fetch('/api/admin/products?active=true')
      if (res.ok) {
        const data = await res.json()
        setCatalogProducts(data)
      }
    } catch {}
  }

  const handleOpenEdit = (order: Order) => {
    setEditingOrder(order)
    setEditFormData({
      customerName: order.customerName || '',
      customerPhone: order.customerPhone || '',
      customerAddress: order.customerAddress || '',
      addressNumber: order.addressNumber || '',
      reference: order.reference || '',
      observations: order.observations || '',
      paymentMethod: order.paymentMethod || 'dinheiro',
      changeFor: order.changeFor ? String(order.changeFor) : '',
      status: order.status || 'novo',
    })
    setEditItems(
      (order.items || []).map((it) => {
        let fls: string[] = []
        if (it.flavors) {
          try {
            fls = typeof it.flavors === 'string' ? JSON.parse(it.flavors) : it.flavors
          } catch {}
        }
        const extrasSum = (it.extras || []).reduce(
          (sum: number, e: any) => sum + (Number(e.price) || 0) * (Number(e.quantity) || 1),
          0
        )
        const unitP = (it as any).unitPrice != null ? Number((it as any).unitPrice) : Math.max(0, (Number(it.totalPrice || 0) / (it.quantity || 1)) - extrasSum)
        return {
          id: it.id || `it-${Date.now()}-${Math.random()}`,
          productId: (it as any).productId || (it.product as any)?.id,
          name: it.product?.name || 'Produto',
          quantity: it.quantity || 1,
          unitPrice: unitP,
          totalPrice: Number(it.totalPrice || (unitP + extrasSum) * (it.quantity || 1)),
          flavors: Array.isArray(fls) ? fls : [],
          extras: (it.extras || []).map((e) => ({
            extraId: (e as any).extraId || (e.extra as any)?.id,
            name: (e as any).nameSnapshot || e.extra?.name || 'Adicional',
            price: Number(e.price || 0),
            quantity: Number(e.quantity || 1),
          })),
          complements: (it.complements || []).map((c) => ({
            complementId: (c as any).complementId || (c.complement as any)?.id,
            name: c.complement?.name || (c as any).name || 'Complemento',
          })),
          observations: it.observations || '',
        }
      })
    )
    setSelectedAddProductId('')
    setAddQty(1)
    setAddSelectedFlavors([])
    setAddSelectedExtras([])
    setAddObservations('')
    fetchCatalogProducts()
  }

  const handleChangeItemQty = (idx: number, delta: number) => {
    setEditItems((prev) => {
      const next = [...prev]
      const item = next[idx]
      if (!item) return prev
      const newQty = (item.quantity || 1) + delta
      if (newQty <= 0) {
        next.splice(idx, 1)
        return next
      }
      const extrasSum = (item.extras || []).reduce(
        (sum: number, e: any) => sum + (Number(e.price) || 0) * (Number(e.quantity) || 1),
        0
      )
      const baseUnit = Number(item.unitPrice || 0)
      item.quantity = newQty
      item.totalPrice = (baseUnit + extrasSum) * newQty
      return next
    })
  }

  const handleRemoveItem = (idx: number) => {
    setEditItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleAddProductToOrder = () => {
    const prod = catalogProducts.find((p) => p.id === selectedAddProductId)
    if (!prod) {
      toast.error('Selecione um produto')
      return
    }

    if (prod.flavors && prod.flavors.length > 0 && addSelectedFlavors.length === 0) {
      toast.error(`Por favor, selecione ao menos 1 sabor para ${prod.name}`)
      return
    }

    let basePrice = Number(prod.price || 0)
    if (prod.flavors && prod.flavors.length > 0 && addSelectedFlavors.length > 0) {
      const matchedFlavors = prod.flavors.filter((f: any) => addSelectedFlavors.includes(f.name))
      const flavorPrices = matchedFlavors.map((f: any) => Number(f.price)).filter((p: number) => !isNaN(p) && p > 0)
      if (flavorPrices.length > 0) {
        basePrice = Math.max(...flavorPrices)
      }
    }

    const extrasTotal = addSelectedExtras.reduce(
      (acc: number, e: any) => acc + (Number(e.price) || 0) * (Number(e.quantity) || 1),
      0
    )
    const unitPrice = basePrice
    const totalPrice = (basePrice + extrasTotal) * addQty

    const newItem = {
      id: `new-${Date.now()}-${Math.random()}`,
      productId: prod.id,
      name: prod.name,
      quantity: addQty,
      unitPrice: unitPrice,
      totalPrice: totalPrice,
      flavors: [...addSelectedFlavors],
      extras: [...addSelectedExtras],
      complements: [],
      observations: addObservations.trim(),
    }

    setEditItems((prev) => [...prev, newItem])
    setSelectedAddProductId('')
    setAddQty(1)
    setAddSelectedFlavors([])
    setAddSelectedExtras([])
    setAddObservations('')
    toast.success(`✓ ${prod.name} adicionado ao pedido!`)
  }

  const computedSubtotal = editItems.reduce(
    (acc, it) => acc + Number(it.totalPrice || (it.unitPrice || 0) * (it.quantity || 1)),
    0
  )
  const computedDeliveryFee = Number(editingOrder?.deliveryFee || 0)
  const computedTotal = computedSubtotal + computedDeliveryFee

  const handleSaveEdit = async () => {
    if (!editingOrder) return
    if (editItems.length === 0) {
      toast.error('O pedido precisa ter pelo menos um item!')
      return
    }
    setIsSavingEdit(true)
    try {
      const payload = {
        ...editFormData,
        items: editItems,
        subtotal: computedSubtotal,
        deliveryFee: computedDeliveryFee,
        total: computedTotal,
      }
      const res = await fetch(`/api/admin/orders/${editingOrder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        toast.success('✓ Pedido e itens atualizados com sucesso!')
        setEditingOrder(null)
        fetchOrders()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Erro ao atualizar pedido')
      }
    } catch {
      toast.error('Erro ao atualizar pedido')
    } finally {
      setIsSavingEdit(false)
    }
  }

  const filteredOrders = orders.filter((order) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase().trim()
    const cleanQ = q.replace('#', '')
    const matchNum = String(order.orderNumber).includes(cleanQ)
    const matchName = (order.customerName || '').toLowerCase().includes(q)
    const matchPhone = (order.customerPhone || '').includes(q)
    return matchNum || matchName || matchPhone
  })

  const pickupOrders = filteredOrders
    .filter((order) => order.status === pickupDrop.key)
    .sort((a, b) => {
      const timeA = new Date(a.readyForPickupAt || a.preparedAt || a.createdAt).getTime()
      const timeB = new Date(b.readyForPickupAt || b.preparedAt || b.createdAt).getTime()
      if (timeB !== timeA) return timeB - timeA
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })

  const comandaOrders = filteredOrders
    .filter((order) => order.status === comandaDrop.key)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())


  return (
    <div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Pedidos em Tempo Real</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Acompanhe e gerencie pedidos de delivery, retiradas no balcão e comandas locais da casa
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Botão 1: Delivery Aberto/Fechado */}
          <button
            onClick={toggleDelivery}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-xs transition-all shadow-sm ${
              deliveryOpen
                ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 dark:hover:bg-emerald-900/50 border border-emerald-300 dark:border-emerald-800'
                : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/50 border border-red-300 dark:border-red-800'
            }`}
            title="Ligar ou desligar o recebimento de pedidos no site de delivery (não afeta pedidos locais)"
          >
            {deliveryOpen ? <ToggleRight className="w-4 h-4 text-emerald-600" /> : <ToggleLeft className="w-4 h-4 text-red-600" />}
            <span>{deliveryOpen ? '🟢 Delivery Aberto' : '🔴 Delivery Fechado'}</span>
          </button>

          {/* Botão 2: Casa Aberta/Fechada */}
          <button
            onClick={toggleHouse}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-xs transition-all shadow-sm ${
              houseOpen
                ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-200 dark:hover:bg-indigo-900/50 border border-indigo-300 dark:border-indigo-800'
                : 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 hover:bg-amber-200 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-800'
            }`}
            title="Controla o funcionamento do atendimento presencial da casa"
          >
            <Store className="w-4 h-4" />
            <span>{houseOpen ? '🟢 Casa Aberta' : '🔴 Casa Fechada'}</span>
          </button>

          {/* Botão 3: Processar Fechamento de Caixa */}
          <button
            onClick={() => setShowCashierModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-xs transition-all bg-gray-900 hover:bg-black text-white dark:bg-gray-800 dark:hover:bg-gray-700 shadow-sm border border-gray-700 hover:border-gray-500 active:scale-95"
            title="Encerra o caixa do turno, limpa o Kanban e consolida dados no Resumo Diário"
          >
            <Lock className="w-4 h-4 text-amber-400" />
            <span>Processar Fechamento de Caixa</span>
          </button>
        </div>
      </div>

      {/* BARRA DE PESQUISA REATIVA */}
      <div className="relative mb-5">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
          <Search className="w-4 h-4" />
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="🔍 Buscar por nº do pedido (#123) ou nome do cliente..."
          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm transition-all text-gray-900 dark:text-white placeholder:text-gray-400"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            title="Limpar busca"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Kanban Board */}
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={resetDragState}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {columns.map((col) => {
            const columnOrders = filteredOrders
              .filter((o) => o.status === col.key)
              .sort((a, b) => {
                const getTs = (o: Order) => {
                  if (col.key === 'novo') return new Date(o.createdAt || 0).getTime()
                  if (col.key === 'em_preparo') return new Date(o.preparedAt || o.createdAt || 0).getTime()
                  if (col.key === 'em_rota') return new Date(o.sentAt || o.preparedAt || o.createdAt || 0).getTime()
                  if (col.key === 'entregue') return new Date(o.deliveredAt || o.sentAt || o.readyForPickupAt || o.createdAt || 0).getTime()
                  return new Date(o.createdAt || 0).getTime()
                }
                const diff = getTs(b) - getTs(a)
                if (diff !== 0) return diff
                return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              })
            const isOver = dragOverCol === col.key


            return (
              <KanbanColumn
                key={col.key}
                column={col}
                orders={columnOrders}
                isOver={isOver}
                hasActiveDrag={draggingId !== null}
              >
                {columnOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    onCancel={cancelOrder}
                    onOpenWhatsapp={(phone) => router.push(`/admin/whatsapp?phone=${encodeURIComponent(phone)}`)}
                    onUpdateStatus={updateStatus}
                    onEdit={handleOpenEdit}
                    onPrint={(o) => setPrintingOrder(o)}
                  />
                ))}
              </KanbanColumn>
            )
          })}
        </div>

        <div className="space-y-4">
          <PickupShelf orders={pickupOrders} isOver={dragOverCol === pickupDrop.key} hasActiveDrag={draggingId !== null}>
            {pickupOrders.map((order) => (
              <div key={order.id} className="w-[min(20rem,82vw)] flex-shrink-0">
                <OrderCard
                  order={order}
                  onCancel={cancelOrder}
                  onOpenWhatsapp={(phone) => router.push(`/admin/whatsapp?phone=${encodeURIComponent(phone)}`)}
                  onUpdateStatus={updateStatus}
                  onEdit={handleOpenEdit}
                  onPrint={(o) => setPrintingOrder(o)}
                />
              </div>
            ))}
          </PickupShelf>

          <ComandaShelf orders={comandaOrders} isOver={dragOverCol === comandaDrop.key} hasActiveDrag={draggingId !== null}>
            {comandaOrders.map((order) => (
              <div key={order.id} className="w-[min(20rem,82vw)] flex-shrink-0">
                <OrderCard
                  order={order}
                  onCancel={cancelOrder}
                  onOpenWhatsapp={(phone) => router.push(`/admin/whatsapp?phone=${encodeURIComponent(phone)}`)}
                  onUpdateStatus={updateStatus}
                  onEdit={handleOpenEdit}
                  onPrint={(o) => setPrintingOrder(o)}
                />
              </div>
            ))}
          </ComandaShelf>
        </div>
      </DndContext>

      {/* MODAL DE EDIÇÃO DE PEDIDO */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-lg p-6 border border-gray-200 dark:border-gray-800 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-800">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span>✏️ Editar Pedido #{editingOrder.orderNumber}</span>
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">Atualize informações do cliente ou do pedido</p>
              </div>
              <button
                onClick={() => setEditingOrder(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Nome do Cliente</label>
                <input
                  type="text"
                  value={editFormData.customerName}
                  onChange={(e) => setEditFormData({ ...editFormData, customerName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={editFormData.customerPhone}
                    onChange={(e) => setEditFormData({ ...editFormData, customerPhone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Status do Pedido</label>
                  <select
                    value={editFormData.status}
                    onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                  >
                    <option value="novo">Novo Pedido</option>
                    <option value="em_preparo">Em Preparo</option>
                    <option value="pronto_retirada">Pronto no Balcão</option>
                    <option value="em_rota">Em Rota de Entrega</option>
                    <option value="entregue">Entregue / Concluído</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Endereço de Entrega</label>
                <input
                  type="text"
                  value={editFormData.customerAddress}
                  onChange={(e) => setEditFormData({ ...editFormData, customerAddress: e.target.value })}
                  placeholder="Rua, Avenida..."
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Número</label>
                  <input
                    type="text"
                    value={editFormData.addressNumber}
                    onChange={(e) => setEditFormData({ ...editFormData, addressNumber: e.target.value })}
                    placeholder="123"
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Referência</label>
                  <input
                    type="text"
                    value={editFormData.reference}
                    onChange={(e) => setEditFormData({ ...editFormData, reference: e.target.value })}
                    placeholder="Apto, portão..."
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Forma de Pagamento</label>
                  <select
                    value={editFormData.paymentMethod}
                    onChange={(e) => setEditFormData({ ...editFormData, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="dinheiro">💵 Dinheiro</option>
                    <option value="pix">📱 PIX</option>
                    <option value="cartao_debito">💳 Débito</option>
                    <option value="cartao_credito">💳 Crédito</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Troco para (R$)</label>
                  <input
                    type="number"
                    value={editFormData.changeFor}
                    onChange={(e) => setEditFormData({ ...editFormData, changeFor: e.target.value })}
                    placeholder="Ex: 50.00"
                    step="any"
                    className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">Observações do Pedido</label>
                <textarea
                  value={editFormData.observations}
                  onChange={(e) => setEditFormData({ ...editFormData, observations: e.target.value })}
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {/* Itens do Pedido com Exclusão e Ajuste de Quantidade */}
              <div className="pt-3 border-t border-gray-200 dark:border-gray-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-gray-800 dark:text-gray-200 text-xs">
                    Itens do Pedido ({editItems.length})
                  </label>
                  <span className="text-[11px] text-gray-400">Exclua itens, ajuste quantidades ou adicione novos</span>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto bg-gray-50 dark:bg-gray-800/50 p-2.5 rounded-xl border border-gray-200 dark:border-gray-800">
                  {editItems.length === 0 ? (
                    <div className="text-center py-4 text-xs text-gray-400">
                      Nenhum item restante. Adicione produtos abaixo.
                    </div>
                  ) : (
                    editItems.map((it, idx) => {
                      const qty = it.quantity || 1
                      const unitP = Number(it.unitPrice || 0)
                      const itTotal = Number(it.totalPrice || unitP * qty)

                      return (
                        <div key={it.id || idx} className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 flex items-center justify-between gap-2 text-xs">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline justify-between">
                              <span className="font-bold text-gray-900 dark:text-white truncate">{it.name}</span>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold ml-2 shrink-0">
                                {formatCurrency(itTotal)}
                              </span>
                            </div>
                            <div className="text-[10px] text-gray-500 font-mono">Un: {formatCurrency(unitP)}</div>
                            {it.flavors && it.flavors.length > 0 && (
                              <div className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">
                                Sabores: {it.flavors.join(', ')}
                              </div>
                            )}
                            {it.extras && it.extras.length > 0 && (
                              <div className="space-y-0.5">
                                {it.extras.map((ex: any, i: number) => (
                                  <div key={i} className="text-[10px] text-amber-600 dark:text-amber-400">
                                    + {ex.quantity || 1}x {ex.name} {ex.price > 0 ? `(+${formatCurrency(ex.price)})` : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                            {it.complements && it.complements.length > 0 && (
                              <div className="text-[10px] text-teal-600 dark:text-teal-400">
                                🧩 {it.complements.map((c: any) => c.name || c).join(', ')}
                              </div>
                            )}
                            {it.observations && (
                              <div className="text-[10px] text-gray-400 italic">Obs: {it.observations}</div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleChangeItemQty(idx, -1)}
                              className="w-6 h-6 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 font-bold flex items-center justify-center text-xs transition active:scale-95"
                              title="Diminuir quantidade"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-5 text-center font-bold text-gray-900 dark:text-white font-mono">{qty}</span>
                            <button
                              type="button"
                              onClick={() => handleChangeItemQty(idx, 1)}
                              className="w-6 h-6 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 font-bold flex items-center justify-center text-xs transition active:scale-95"
                              title="Aumentar quantidade"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="w-6 h-6 ml-1 rounded bg-red-100 dark:bg-red-900/30 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-white flex items-center justify-center transition"
                              title="Excluir este item do pedido"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>

                {/* Adicionar Produto ao Pedido */}
                <div className="p-3 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-xl border border-indigo-200/60 dark:border-indigo-800/40 space-y-2 text-xs">
                  <label className="block font-bold text-indigo-700 dark:text-indigo-300 text-[11px] uppercase tracking-wider">
                    ➕ Adicionar Produto ao Pedido
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={selectedAddProductId}
                      onChange={(e) => {
                        setSelectedAddProductId(e.target.value)
                        setAddSelectedFlavors([])
                        setAddSelectedExtras([])
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 text-gray-900 dark:text-white"
                    >
                      <option value="">-- Selecione um produto para adicionar --</option>
                      {catalogProducts
                        .filter((p) => p.active !== false)
                        .map((p) => {
                          const optNotes: string[] = []
                          if (p.flavors && p.flavors.length > 0) optNotes.push(`${p.flavors.length} sabores`)
                          if (p.extras && p.extras.length > 0) optNotes.push(`${p.extras.length} adicionais`)
                          const hasOpts = optNotes.length > 0 ? ` (${optNotes.join(', ')})` : ''
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} - {formatCurrency(p.price)}{hasOpts}
                            </option>
                          )
                        })}
                    </select>

                    <div className="flex items-center gap-1 bg-white dark:bg-gray-900 px-2 py-1 rounded-xl border border-gray-200 dark:border-gray-700">
                      <button
                        type="button"
                        onClick={() => setAddQty(Math.max(1, addQty - 1))}
                        className="w-5 h-5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 font-bold text-xs"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-bold font-mono">{addQty}</span>
                      <button
                        type="button"
                        onClick={() => setAddQty(addQty + 1)}
                        className="w-5 h-5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 font-bold text-xs"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Configuração de Sabores e Adicionais se o produto selecionado tiver */}
                  {(() => {
                    const selProd = catalogProducts.find((p) => p.id === selectedAddProductId)
                    if (!selProd) return null
                    const hasFlavors = selProd.flavors && selProd.flavors.length > 0
                    const hasExtras = selProd.extras && selProd.extras.length > 0
                    if (!hasFlavors && !hasExtras) return null

                    const maxF = selProd.maxFlavors || 1

                    return (
                      <div className="pt-2 border-t border-indigo-200/40 dark:border-indigo-800/40 space-y-2">
                        {hasFlavors && (
                          <div>
                            <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400 mb-1">
                              Selecione até {maxF} sabor(es):
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {selProd.flavors.map((f: any) => {
                                const isSel = addSelectedFlavors.includes(f.name)
                                const fPrice = Number(f.price || 0)
                                return (
                                  <button
                                    type="button"
                                    key={f.id || f.name}
                                    onClick={() => {
                                      if (isSel) {
                                        setAddSelectedFlavors((prev) => prev.filter((n) => n !== f.name))
                                      } else {
                                        if (addSelectedFlavors.length >= maxF) {
                                          toast.error(`Máximo de ${maxF} sabor(es)`)
                                          return
                                        }
                                        setAddSelectedFlavors((prev) => [...prev, f.name])
                                      }
                                    }}
                                    className={`px-2 py-1 rounded-lg text-xs font-semibold border transition ${
                                      isSel
                                        ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-purple-400'
                                    }`}
                                  >
                                    {isSel ? '✓ ' : '+ '}{f.name}{fPrice > 0 ? ` (+${formatCurrency(fPrice)})` : ''}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {hasExtras && (
                          <div>
                            <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mb-1">
                              Adicionais:
                            </div>
                            <div className="space-y-1">
                              {selProd.extras.map((pe: any) => {
                                const ex = pe.extra || pe
                                const isChecked = addSelectedExtras.some((x: any) => (x.extraId || x.id) === ex.id)
                                return (
                                  <label
                                    key={ex.id}
                                    className="flex items-center justify-between p-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 cursor-pointer"
                                  >
                                    <span className="font-medium text-gray-800 dark:text-gray-200">{ex.name}</span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                                        +{formatCurrency(ex.price)}
                                      </span>
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setAddSelectedExtras((prev) => [
                                              ...prev,
                                              { extraId: ex.id, name: ex.name, price: ex.price, quantity: 1 },
                                            ])
                                          } else {
                                            setAddSelectedExtras((prev) =>
                                              prev.filter((x: any) => (x.extraId || x.id) !== ex.id)
                                            )
                                          }
                                        }}
                                        className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
                                      />
                                    </div>
                                  </label>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* Resumo do Item Sendo Adicionado */}
                  {(() => {
                    const selProd = catalogProducts.find((p) => p.id === selectedAddProductId)
                    if (!selProd) return null
                    let baseP = Number(selProd.price || 0)
                    if (selProd.flavors && selProd.flavors.length > 0 && addSelectedFlavors.length > 0) {
                      const matched = selProd.flavors.filter((f: any) => addSelectedFlavors.includes(f.name))
                      const prices = matched.map((f: any) => Number(f.price)).filter((p: number) => !isNaN(p) && p > 0)
                      if (prices.length > 0) baseP = Math.max(...prices)
                    }
                    const extrasP = addSelectedExtras.reduce((sum: number, e: any) => sum + (Number(e.price) || 0) * (Number(e.quantity) || 1), 0)
                    const itemUnitTotal = baseP + extrasP
                    const itemGrandTotal = itemUnitTotal * addQty

                    return (
                      <div className="flex justify-between items-center text-[11px] bg-white dark:bg-gray-900 px-2.5 py-1.5 rounded-lg border border-indigo-100 dark:border-indigo-900/50">
                        <span className="text-gray-500">Unidade: <strong className="font-mono text-gray-800 dark:text-gray-200">{formatCurrency(itemUnitTotal)}</strong></span>
                        <span className="text-indigo-600 dark:text-indigo-400 font-bold">Total item ({addQty}x): <strong className="font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(itemGrandTotal)}</strong></span>
                      </div>
                    )
                  })()}

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={addObservations}
                      onChange={(e) => setAddObservations(e.target.value)}
                      placeholder="Obs do item (opcional)..."
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddProductToOrder}
                      disabled={!selectedAddProductId}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl transition text-xs flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </div>

                {/* Resumo Financeiro Atualizado */}
                <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 text-xs space-y-1">
                  <div className="flex justify-between text-gray-500 dark:text-gray-400">
                    <span>Subtotal dos Itens:</span>
                    <span className="font-mono text-gray-900 dark:text-white font-bold">{formatCurrency(computedSubtotal)}</span>
                  </div>
                  {computedDeliveryFee > 0 && (
                    <div className="flex justify-between text-gray-500 dark:text-gray-400">
                      <span>Taxa de Entrega:</span>
                      <span className="font-mono text-gray-900 dark:text-white font-bold">{formatCurrency(computedDeliveryFee)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-sm text-gray-900 dark:text-white pt-1 border-t border-gray-200 dark:border-gray-800">
                    <span>Total Atualizado:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 text-base">{formatCurrency(computedTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-3 border-t border-gray-200 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="flex-1 btn-secondary"
                disabled={isSavingEdit}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={isSavingEdit}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 px-4 rounded-xl transition text-xs shadow-md shadow-indigo-900/30 flex items-center justify-center gap-1.5 active:scale-95"
              >
                {isSavingEdit ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE IMPRESSÃO / PREVIEW DO CUPOM TÉRMICO */}
      {printingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm p-5 border border-gray-200 dark:border-gray-800 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-800">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <Printer className="w-4 h-4 text-indigo-500" />
                  <span>Preview de Impressão #{printingOrder.orderNumber}</span>
                </h3>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">Cupom térmico para cozinha / cliente</p>
              </div>
              <button
                onClick={() => setPrintingOrder(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* PREVIEW VISUAL DO CUPOM TÉRMICO (ESTILO PAPEL TÉRMICO 80MM) */}
            <div className="flex-1 overflow-y-auto my-3 p-4 bg-amber-50/50 dark:bg-black/60 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 font-mono text-xs text-gray-800 dark:text-gray-200 shadow-inner select-text">
              <div className="text-center font-bold pb-2 border-b border-dashed border-gray-400 dark:border-gray-600">
                <div className="text-sm uppercase tracking-wider">AllDelivery</div>
                <div className="text-[10px] text-gray-500">CUPOM DE PEDIDO</div>
                <div className="text-base font-black mt-1">#{printingOrder.orderNumber}</div>
                <div className="text-[10px] text-gray-400">{formatDate(printingOrder.createdAt)}</div>
              </div>

              <div className="py-2 border-b border-dashed border-gray-400 dark:border-gray-600 text-[11px] space-y-0.5">
                <div><strong>Cliente:</strong> {printingOrder.customerName}</div>
                {printingOrder.customerPhone && <div><strong>Tel:</strong> {formatPhone(printingOrder.customerPhone)}</div>}
                {printingOrder.type === 'delivery' && (
                  <div>
                    <strong>Entrega:</strong> {formatOrderAddress(printingOrder.customerAddress, printingOrder.addressNumber)}
                    {printingOrder.reference && <div><strong>Ref:</strong> {printingOrder.reference}</div>}
                  </div>
                )}
                {printingOrder.type === 'retirada' && <div><strong>Tipo:</strong> 📦 Retirada no Balcão</div>}
                {(printingOrder.type === 'rapido' || printingOrder.type === 'local') && !printingOrder.comanda && <div><strong>Tipo:</strong> ⚡ Pedido Rápido (Balcão)</div>}
                {printingOrder.comanda && <div><strong>Mesa:</strong> #{printingOrder.comanda.number}</div>}
                {printingOrder.reference && printingOrder.reference.includes('Mesa #') && <div><strong>{printingOrder.reference}</strong></div>}
                {printingOrder.observations && (
                  <div className="italic mt-1 text-gray-600 dark:text-gray-400">
                    <strong>Obs:</strong> {printingOrder.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim()}
                  </div>
                )}
              </div>

              {/* ITENS */}
              <div className="py-2 border-b border-dashed border-gray-400 dark:border-gray-600 space-y-1.5">
                <div className="font-bold uppercase text-[10px] text-gray-500">Itens</div>
                {printingOrder.items.map((it) => (
                  <div key={it.id} className="text-xs">
                    <div className="flex justify-between items-baseline">
                      <span className="font-bold">{it.quantity}x {it.product?.name || (it as any).name || 'Produto'}</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{formatCurrency(it.totalPrice)}</span>
                    </div>
                    {it.flavors && (() => {
                      try {
                        const fl = typeof it.flavors === 'string' ? JSON.parse(it.flavors) : it.flavors
                        return Array.isArray(fl) && fl.length > 0 ? (
                          <div className="text-[10px] ml-2 text-purple-600 dark:text-purple-400 font-medium">Sabores: {fl.join(', ')}</div>
                        ) : null
                      } catch { return null }
                    })()}
                    {it.extras && it.extras.map((ex, i) => (
                      <div key={i} className="text-[10px] ml-2 text-amber-600 dark:text-amber-400">
                        + {ex.quantity}x {ex.extra?.name || (ex as any).nameSnapshot || (ex as any).name || 'Adicional'} {ex.price > 0 ? `(+${formatCurrency(ex.price)})` : ''}
                      </div>
                    ))}
                    {it.complements?.map((cp, i) => (
                      <div key={i} className="text-[10px] ml-2 text-teal-600 dark:text-teal-400">🧩 {cp.complement?.name || (cp as any).name || cp}</div>
                    ))}
                    {it.observations && <div className="text-[10px] ml-2 italic text-gray-400">Obs: {it.observations}</div>}
                  </div>
                ))}
              </div>

              {/* TOTAIS */}
              <div className="pt-2 text-xs space-y-1">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="font-mono">{formatCurrency(printingOrder.subtotal)}</span>
                </div>
                {printingOrder.deliveryFee > 0 && (
                  <div className="flex justify-between">
                    <span>Taxa Entrega:</span>
                    <span className="font-mono">{formatCurrency(printingOrder.deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-sm pt-1 border-t border-dashed border-gray-400 dark:border-gray-600">
                  <span>TOTAL:</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 font-black text-base">{formatCurrency(printingOrder.total)}</span>
                </div>
                <div className="flex justify-between text-[11px] pt-1 text-gray-600 dark:text-gray-400">
                  <span>Pagamento:</span>
                  <span className="uppercase font-bold">{getPaymentMethodLabel(printingOrder.paymentMethod)}</span>
                </div>
                {printingOrder.paymentMethod === 'dinheiro' && printingOrder.changeFor && (
                  <div className="flex justify-between text-[11px] text-amber-700 dark:text-amber-400 font-bold">
                    <span>Pago pelo Cliente:</span>
                    <span className="font-mono">{formatCurrency(printingOrder.changeFor)}</span>
                  </div>
                )}
                {printingOrder.changeFor && printingOrder.changeFor > printingOrder.total && (
                  <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400 font-bold pt-1 border-t border-dashed border-gray-400 dark:border-gray-600">
                    <span>TROCO A DEVOLVER:</span>
                    <span className="font-mono font-black">{formatCurrency(printingOrder.changeFor - printingOrder.total)}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setPrintingOrder(null)}
                className="flex-1 btn-secondary py-2.5 text-xs font-bold"
              >
                Fechar
              </button>
              <button
                onClick={() => {
                  window.print()
                }}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 px-4 rounded-xl transition text-xs shadow-md shadow-indigo-900/30 flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Fechamento de Caixa */}
      {showCashierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md p-6 border border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Processar Fechamento de Caixa?</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">Encerramento do turno e arquivamento das vendas</p>
              </div>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
              Ao confirmar o fechamento de caixa, o turno atual será encerrado.
            </p>
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3 mb-5">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300 mb-1">As seguintes listas ativas serão limpas do Kanban:</p>
              <ul className="text-xs text-amber-700 dark:text-amber-400 space-y-1 list-disc list-inside">
                <li>Novos Pedidos</li>
                <li>Em Preparo</li>
                <li>Em Rota</li>
                <li>Balcão</li>
                <li>Entregues</li>
              </ul>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-bold mt-2">
                ✓ Todos os pedidos entregues e finalizados estarão no Resumo Diário.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowCashierModal(false)}
                className="flex-1 btn-secondary"
                disabled={isClosingCashier}
              >
                Cancelar
              </button>
              <button
                onClick={confirmCloseCashier}
                disabled={isClosingCashier}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 px-4 rounded-xl transition-colors text-xs shadow-md shadow-red-900/30"
              >
                {isClosingCashier ? 'Fechando...' : 'Confirmar Fechamento de Caixa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
