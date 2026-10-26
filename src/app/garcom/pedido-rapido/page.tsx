'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Zap,
  Search,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Clock,
  User,
  Phone,
  DollarSign,
  FileText,
  CreditCard,
  QrCode,
  Banknote,
  ArrowRight,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
  ArrowLeft,
  LogOut,
  UtensilsCrossed,
} from 'lucide-react'
import { signOut } from 'next-auth/react'
import { formatCurrency } from '@/lib/utils'
import { getAvailableComplements, getAvailableFlavors } from '@/lib/product-availability'
import toast from 'react-hot-toast'
import DeliveryAddressFormWithMap, { type DeliveryFormData } from '@/components/delivery/DeliveryAddressFormWithMap'
import OrderCreatedModalWithWhatsapp from '@/components/delivery/OrderCreatedModalWithWhatsapp'
import { type OrderDataForWhatsapp } from '@/lib/order-whatsapp'

interface Category {
  id: string
  name: string
}

interface Extra {
  id: string
  name: string
  price: number
}

interface Flavor {
  id: string
  name: string
  price: number | null
  active: boolean
}

interface Product {
  id: string
  name: string
  description?: string | null
  price: number
  image: string | null
  active: boolean
  categoryId: string
  type: 'simples' | 'variavel'
  maxFlavors: number
  extras: { extra: Extra }[]
  flavors: Flavor[]
  complements: { complement: { id: string; name: string; active: boolean } }[]
}

interface CartItem {
  product: Product
  quantity: number
  observations: string
  extras: { extraId: string; name: string; price: number; quantity: number }[]
  flavors: string[]
  complements: string[]
  unitPrice: number
  totalPrice: number
}

export default function GarcomPedidoRapidoPage() {
  const router = useRouter()
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Modalidade de Pedido: Balcão vs Delivery
  const [orderType, setOrderType] = useState<'retirada' | 'delivery'>('delivery')

  // Carrinho
  const [cart, setCart] = useState<CartItem[]>([])
  const [showCartDrawer, setShowCartDrawer] = useState(false)

  // Dados do pedido (Balcão)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito'>('dinheiro')
  const [changeFor, setChangeFor] = useState('')
  const [observations, setObservations] = useState('')

  // Dados de Entrega (Delivery)
  const [deliveryData, setDeliveryData] = useState<DeliveryFormData>({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    addressNumber: '',
    reference: '',
    customerLat: null,
    customerLng: null,
    deliveryZoneId: null,
    deliveryZoneName: null,
    deliveryFee: 0,
  })

  // Modal de Customização de Produto
  const [modalProduct, setModalProduct] = useState<Product | null>(null)
  const [modalQty, setModalQty] = useState(1)
  const [modalExtras, setModalExtras] = useState<{ extraId: string; name: string; price: number; quantity: number }[]>([])
  const [modalFlavors, setModalFlavors] = useState<string[]>([])
  const [modalComplements, setModalComplements] = useState<string[]>([])
  const [modalObs, setModalObs] = useState('')

  // Sucesso com WhatsApp
  const [orderModalWhatsappData, setOrderModalWhatsappData] = useState<OrderDataForWhatsapp | null>(null)
  const [showWhatsappModal, setShowWhatsappModal] = useState(false)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    setLoading(true)
    try {
      const [catRes, prodRes] = await Promise.all([
        fetch('/api/admin/categories'),
        fetch('/api/admin/products?active=true'),
      ])
      if (catRes.ok) {
        const cats = await catRes.json()
        setCategories(cats)
        if (cats.length > 0 && !selectedCategory) {
          setSelectedCategory(cats[0].id)
        }
      }
      if (prodRes.ok) setProducts(await prodRes.json())
    } catch {
      toast.error('Erro ao carregar cardápio')
    } finally {
      setLoading(false)
    }
  }

  const openProductModal = (product: Product) => {
    const hasOptions =
      (product.flavors && product.flavors.length > 0) ||
      (product.extras && product.extras.length > 0) ||
      (product.complements && product.complements.length > 0)

    if (!hasOptions) {
      addToCartDirect(product)
      return
    }

    setModalProduct(product)
    setModalQty(1)
    setModalExtras([])
    setModalFlavors([])
    setModalComplements([])
    setModalObs('')
  }

  const addToCartDirect = (product: Product) => {
    const existingIndex = cart.findIndex(
      (c) =>
        c.product.id === product.id &&
        c.extras.length === 0 &&
        c.flavors.length === 0 &&
        c.complements.length === 0 &&
        !c.observations
    )

    if (existingIndex >= 0) {
      const updated = [...cart]
      updated[existingIndex].quantity += 1
      updated[existingIndex].totalPrice = updated[existingIndex].unitPrice * updated[existingIndex].quantity
      setCart(updated)
    } else {
      setCart([
        ...cart,
        {
          product,
          quantity: 1,
          observations: '',
          extras: [],
          flavors: [],
          complements: [],
          unitPrice: product.price,
          totalPrice: product.price,
        },
      ])
    }
    toast.success(`${product.name} adicionado!`, { duration: 1500 })
  }

  const confirmModalProduct = () => {
    if (!modalProduct) return

    let extrasTotal = 0
    modalExtras.forEach((ex) => {
      extrasTotal += ex.price * ex.quantity
    })

    let basePrice = modalProduct.price
    if (modalProduct.type === 'variavel' && modalFlavors.length > 0 && Array.isArray(modalProduct.flavors)) {
      const flavorPrices = modalProduct.flavors
        .filter((fl) => modalFlavors.includes(fl.name) && fl.price != null)
        .map((fl) => Number(fl.price))
      if (flavorPrices.length > 0) {
        basePrice = Math.max(...flavorPrices)
      }
    }

    const unitPrice = basePrice + extrasTotal
    const totalPrice = unitPrice * modalQty

    setCart([
      ...cart,
      {
        product: modalProduct,
        quantity: modalQty,
        observations: modalObs.trim(),
        extras: modalExtras,
        flavors: modalFlavors,
        complements: modalComplements,
        unitPrice,
        totalPrice,
      },
    ])

    setModalProduct(null)
    toast.success(`${modalProduct.name} adicionado!`, { duration: 1500 })
  }

  const updateCartQty = (index: number, delta: number) => {
    const updated = [...cart]
    const item = updated[index]
    const newQty = item.quantity + delta

    if (newQty <= 0) {
      updated.splice(index, 1)
    } else {
      item.quantity = newQty
      item.totalPrice = item.unitPrice * newQty
    }
    setCart(updated)
  }

  const removeCartItem = (index: number) => {
    const updated = [...cart]
    updated.splice(index, 1)
    setCart(updated)
  }

  const cartTotal = cart.reduce((acc, item) => acc + item.totalPrice, 0)
  const cartItemCount = cart.reduce((acc, item) => acc + item.quantity, 0)
  const currentDeliveryFee = orderType === 'delivery' ? deliveryData.deliveryFee : 0
  const grandTotal = cartTotal + currentDeliveryFee

  const resetAllForms = () => {
    setShowWhatsappModal(false)
    setShowCartDrawer(false)
    setCart([])
    setCustomerName('')
    setCustomerPhone('')
    setChangeFor('')
    setObservations('')
    setDeliveryData({
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      addressNumber: '',
      reference: '',
      customerLat: null,
      customerLng: null,
      deliveryZoneId: null,
      deliveryZoneName: null,
      deliveryFee: 0,
    })
  }

  const handleSubmit = async () => {
    if (cart.length === 0) {
      toast.error('Adicione ao menos um produto no pedido.')
      return
    }

    if (orderType === 'delivery') {
      const cleanPhone = (deliveryData.customerPhone || '').replace(/\D/g, '')
      if (cleanPhone.length < 8) {
        toast.error('Informe o telefone/WhatsApp do cliente para a entrega.')
        return
      }
      if (!deliveryData.customerName || !deliveryData.customerName.trim()) {
        toast.error('Informe o nome do cliente.')
        return
      }
      if (!deliveryData.customerAddress || !deliveryData.customerAddress.trim()) {
        toast.error('Informe o endereço de entrega do cliente.')
        return
      }
    }

    if (paymentMethod === 'dinheiro' && changeFor) {
      const changeVal = parseFloat(changeFor)
      if (changeVal < grandTotal) {
        toast.error('O valor para troco não pode ser menor que o total do pedido.')
        return
      }
    }

    setSubmitting(true)
    try {
      const isDelivery = orderType === 'delivery'
      const payloadCustomerName = isDelivery ? deliveryData.customerName.trim() : (customerName.trim() || 'Balcão')
      const payloadCustomerPhone = isDelivery ? deliveryData.customerPhone.trim() : (customerPhone.trim() || '')
      const payloadAddress = isDelivery ? deliveryData.customerAddress.trim() : ''
      const payloadAddressNumber = isDelivery ? deliveryData.addressNumber.trim() : null
      const payloadReference = isDelivery ? deliveryData.reference.trim() : null

      const payload = {
        customerName: payloadCustomerName,
        customerPhone: payloadCustomerPhone,
        customerAddress: payloadAddress,
        addressNumber: payloadAddressNumber,
        reference: payloadReference,
        customerLat: isDelivery ? deliveryData.customerLat : null,
        customerLng: isDelivery ? deliveryData.customerLng : null,
        deliveryZoneId: isDelivery ? deliveryData.deliveryZoneId : null,
        deliveryFee: isDelivery ? deliveryData.deliveryFee : 0,
        type: orderType,
        paymentMethod,
        changeFor: paymentMethod === 'dinheiro' && changeFor ? parseFloat(changeFor) : null,
        observations: observations.trim() || (isDelivery ? 'Pedido Rápido Garçom (Delivery)' : 'Pedido Rápido Garçom (Balcão)'),
        items: cart.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          observations: item.observations || '',
          flavors: item.flavors,
          complements: item.complements,
          extras: item.extras.map((ex) => ({ extraId: ex.extraId, quantity: ex.quantity })),
        })),
      }

      const res = await fetch('/api/admin/orders/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (res.ok) {
        const data = await res.json()

        const whatsappData: OrderDataForWhatsapp = {
          id: data.id,
          orderNumber: data.orderNumber,
          customerName: payloadCustomerName,
          customerPhone: payloadCustomerPhone,
          customerAddress: payloadAddress,
          addressNumber: payloadAddressNumber,
          reference: payloadReference,
          items: cart.map((it) => ({
            name: it.product.name,
            quantity: it.quantity,
            price: it.unitPrice,
            flavors: it.flavors,
            extras: it.extras,
            complements: it.complements,
            observations: it.observations,
          })),
          subtotal: cartTotal,
          deliveryFee: isDelivery ? deliveryData.deliveryFee : 0,
          total: data.total || grandTotal,
          paymentMethod,
          changeFor: payload.changeFor,
          observations: payload.observations,
          type: orderType,
          deliveryZoneName: deliveryData.deliveryZoneName,
        }

        setOrderModalWhatsappData(whatsappData)
        setShowWhatsappModal(true)
        setShowCartDrawer(false)
        toast.success(`Pedido #${data.orderNumber} lançado com sucesso!`, { duration: 4000 })
      } else {
        const err = await res.json()
        toast.error(err.error || 'Erro ao criar pedido rápido')
      }
    } catch {
      toast.error('Erro de conexão ao enviar pedido')
    } finally {
      setSubmitting(false)
    }
  }

  const filteredProducts = products.filter((p) => {
    if (search.trim()) {
      return (
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(search.toLowerCase()))
      )
    }
    return selectedCategory ? p.categoryId === selectedCategory : true
  })

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 flex flex-col pb-24">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-gray-900/90 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.push('/garcom')}
              className="p-2 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
              title="Voltar para Mesas"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base font-black flex items-center gap-1.5">
                <span className="text-amber-500">⚡</span> Pedido Rápido Garçom
              </h1>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Atendimento ágil para Balcão ou Delivery
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchData}
              className="p-2 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              title="Atualizar"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="p-2 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Switch Navegação Garçom */}
        <div className="max-w-4xl mx-auto mt-2 pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.push('/garcom')}
            className="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
          >
            <UtensilsCrossed className="w-3.5 h-3.5" /> Mesas & Comandas
          </button>
          <button
            type="button"
            className="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 bg-primary-600 text-white shadow-sm"
          >
            <Zap className="w-3.5 h-3.5 fill-white" /> Pedido Rápido
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto w-full p-4 flex-1 space-y-4">
        {/* Seletor de Modalidade: Balcão vs Delivery */}
        <div className="p-1.5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-sm flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOrderType('delivery')}
            className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2 ${
              orderType === 'delivery'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            <span className="text-base">🛵</span> Pedido Rápido Delivery
          </button>
          <button
            type="button"
            onClick={() => setOrderType('retirada')}
            className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2 ${
              orderType === 'retirada'
                ? 'bg-amber-500 text-white shadow-md'
                : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            <span className="text-base">⚡</span> Balcão / Retirada
          </button>
        </div>

        {/* Busca de Produtos */}
        <div className="relative">
          <input
            type="text"
            placeholder="Buscar produto por nome ou descrição..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input w-full pl-10 pr-10 text-sm py-2.5 rounded-2xl shadow-sm"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-3.5 text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Categorias Tabs (se não estiver buscando) */}
        {!search.trim() && (
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                  selectedCategory === cat.id
                    ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900 shadow-sm'
                    : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-100'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Grade de Produtos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredProducts.map((prod) => {
            const inCart = cart.find((c) => c.product.id === prod.id)
            const qtyInCart = cart
              .filter((c) => c.product.id === prod.id)
              .reduce((s, c) => s + c.quantity, 0)

            return (
              <div
                key={prod.id}
                onClick={() => openProductModal(prod)}
                className="p-3.5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-primary-400 dark:hover:border-primary-600 transition shadow-sm cursor-pointer flex items-center justify-between gap-3 active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-sm text-gray-900 dark:text-white truncate">
                      {prod.name}
                    </h3>
                    {qtyInCart > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-primary-600 text-white shrink-0">
                        {qtyInCart}x
                      </span>
                    )}
                  </div>
                  {prod.description && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1 mt-0.5">
                      {prod.description}
                    </p>
                  )}
                  <p className="text-sm font-black text-primary-600 dark:text-primary-400 font-mono mt-1">
                    {formatCurrency(prod.price)}
                  </p>
                </div>

                <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0 font-black">
                  <Plus className="w-4 h-4" />
                </div>
              </div>
            )
          })}
        </div>
      </main>

      {/* Barra Flutuante de Carrinho / Checkout */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-800 p-3 shadow-2xl">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-11 h-11 rounded-xl bg-primary-600 text-white flex items-center justify-center shadow-md">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">
                  {cartItemCount}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider">
                  {orderType === 'delivery' ? '🛵 Pedido Delivery' : '⚡ Pedido Balcão'}
                </p>
                <p className="text-base font-black text-gray-900 dark:text-white font-mono">
                  {formatCurrency(grandTotal)}
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowCartDrawer(true)}
              className="py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm transition flex items-center gap-2 shadow-lg shadow-emerald-600/25 active:scale-95"
            >
              <span>Ver Pedido & Concluir</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Drawer / Modal de Finalização do Pedido */}
      {showCartDrawer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in p-0 sm:p-4">
          <div className="w-full max-w-lg bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl border border-gray-200 dark:border-gray-800 max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Drawer Header */}
            <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                  <span>{orderType === 'delivery' ? '🛵' : '⚡'}</span>
                  {orderType === 'delivery' ? 'Finalizar Pedido Delivery' : 'Finalizar Pedido Balcão'}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {cartItemCount} item(s) selecionado(s)
                </p>
              </div>
              <button
                onClick={() => setShowCartDrawer(false)}
                className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body Scroll */}
            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {/* Itens do Carrinho */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Itens Selecionados:
                </span>
                {cart.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700/60 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-gray-900 dark:text-white truncate">
                        {item.quantity}x {item.product.name}
                      </p>
                      {item.flavors.length > 0 && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {item.flavors.join(' / ')}
                        </p>
                      )}
                      {item.extras.length > 0 && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {item.extras.map((ex) => `+ ${ex.name}`).join(', ')}
                        </p>
                      )}
                      {item.observations && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          Obs: {item.observations}
                        </p>
                      )}
                      <p className="font-mono font-bold text-primary-600 dark:text-primary-400 mt-0.5">
                        {formatCurrency(item.totalPrice)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => updateCartQty(idx, -1)}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center font-bold"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center font-bold">{item.quantity}</span>
                      <button
                        onClick={() => updateCartQty(idx, 1)}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center font-bold"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => removeCartItem(idx)}
                        className="p-1 text-gray-400 hover:text-red-500 ml-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Dados de Entrega / Cliente */}
              <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                {orderType === 'delivery' ? (
                  <DeliveryAddressFormWithMap
                    data={deliveryData}
                    onChange={(upd) => setDeliveryData((prev) => ({ ...prev, ...upd }))}
                    disabled={submitting}
                  />
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 block mb-1">
                        Nome do Cliente (Opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: João, Balcão 1"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="input w-full text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 block mb-1">
                        WhatsApp / Telefone (Opcional)
                      </label>
                      <input
                        type="tel"
                        placeholder="(XX) 9XXXX-XXXX"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="input w-full text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Forma de Pagamento */}
              <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 block">
                  Forma de Pagamento
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'dinheiro', label: '💵 Dinheiro' },
                    { key: 'pix', label: '📱 PIX' },
                    { key: 'cartao_debito', label: '💳 Débito' },
                    { key: 'cartao_credito', label: '💳 Crédito' },
                  ].map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setPaymentMethod(m.key as any)}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                        paymentMethod === m.key
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400'
                          : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {paymentMethod === 'dinheiro' && (
                  <div className="pt-1">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 block mb-1">
                      Troco para (R$)
                    </label>
                    <input
                      type="number"
                      placeholder="Ex: 50.00"
                      value={changeFor}
                      onChange={(e) => setChangeFor(e.target.value)}
                      className="input w-full text-xs"
                    />
                    {changeFor && parseFloat(changeFor) > grandTotal && (
                      <div className="mt-1 p-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-xs font-bold text-amber-800 dark:text-amber-300 flex justify-between">
                        <span>Troco:</span>
                        <span>{formatCurrency(parseFloat(changeFor) - grandTotal)}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Observações */}
              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 block mb-1">
                  Observações do Pedido
                </label>
                <input
                  type="text"
                  placeholder="Ex: Embalar separado, talheres descartáveis"
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 space-y-3">
              {orderType === 'delivery' && (
                <div className="space-y-1 text-xs text-gray-600 dark:text-gray-400 pb-1">
                  <div className="flex justify-between">
                    <span>Subtotal Itens:</span>
                    <span className="font-semibold text-gray-900 dark:text-white">{formatCurrency(cartTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Taxa de Entrega:</span>
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      {formatCurrency(currentDeliveryFee)}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-base font-black text-gray-900 dark:text-white">
                <span>TOTAL:</span>
                <span className="text-xl text-primary-600 dark:text-primary-400 font-mono">
                  {formatCurrency(grandTotal)}
                </span>
              </div>

              <button
                onClick={handleSubmit}
                disabled={submitting || cart.length === 0}
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-extrabold text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 active:scale-95"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Lançando...
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 fill-white" /> Confirmar Pedido ({orderType === 'delivery' ? 'Delivery' : 'Balcão'})
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Customização Produto */}
      {modalProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-gray-100 dark:border-gray-800 animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-gray-900 dark:text-white">
                  {modalProduct.name}
                </h3>
                <p className="text-xs font-bold text-primary-600 dark:text-primary-400">
                  Base: {formatCurrency(modalProduct.price)}
                </p>
              </div>
              <button
                onClick={() => setModalProduct(null)}
                className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {/* Sabores */}
              {modalProduct.type === 'variavel' && modalProduct.flavors?.length > 0 && (
                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Escolha até {modalProduct.maxFlavors} sabores:
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {getAvailableFlavors(modalProduct.flavors).map((fl) => {
                      const selected = modalFlavors.includes(fl.name)
                      return (
                        <button
                          key={fl.id}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setModalFlavors(modalFlavors.filter((f) => f !== fl.name))
                            } else {
                              if (modalFlavors.length < modalProduct.maxFlavors) {
                                setModalFlavors([...modalFlavors, fl.name])
                              } else {
                                toast.error(`Máximo de ${modalProduct.maxFlavors} sabores`)
                              }
                            }
                          }}
                          className={`p-2 rounded-xl border text-xs font-bold text-left transition ${
                            selected
                              ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400'
                              : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {fl.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Adicionais */}
              {modalProduct.extras?.length > 0 && (
                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Adicionais / Extras:
                  </label>
                  <div className="space-y-1.5">
                    {modalProduct.extras.map(({ extra }) => {
                      const currentEx = modalExtras.find((e) => e.extraId === extra.id)
                      const qty = currentEx?.quantity || 0
                      return (
                        <div
                          key={extra.id}
                          className="p-2 rounded-xl border border-gray-200 dark:border-gray-700 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-gray-800 dark:text-gray-200">
                            {extra.name} (+{formatCurrency(extra.price)})
                          </span>
                          <div className="flex items-center gap-1.5">
                            {qty > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (qty <= 1) {
                                    setModalExtras(modalExtras.filter((e) => e.extraId !== extra.id))
                                  } else {
                                    setModalExtras(
                                      modalExtras.map((e) =>
                                        e.extraId === extra.id ? { ...e, quantity: e.quantity - 1 } : e
                                      )
                                    )
                                  }
                                }}
                                className="w-6 h-6 rounded bg-gray-100 dark:bg-gray-800 flex items-center justify-center font-bold"
                              >
                                -
                              </button>
                            )}
                            {qty > 0 && <span className="w-4 text-center font-bold">{qty}</span>}
                            <button
                              type="button"
                              onClick={() => {
                                if (qty === 0) {
                                  setModalExtras([
                                    ...modalExtras,
                                    { extraId: extra.id, name: extra.name, price: extra.price, quantity: 1 },
                                  ])
                                } else {
                                  setModalExtras(
                                    modalExtras.map((e) =>
                                      e.extraId === extra.id ? { ...e, quantity: e.quantity + 1 } : e
                                    )
                                  )
                                }
                              }}
                              className="w-6 h-6 rounded bg-primary-600 text-white flex items-center justify-center font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Observação Item */}
              <div>
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                  Observações do Item
                </label>
                <input
                  type="text"
                  placeholder="Ex: Ponto da carne, bem assada"
                  value={modalObs}
                  onChange={(e) => setModalObs(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>
            </div>

            <div className="p-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between bg-gray-50 dark:bg-gray-950/40">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModalQty(Math.max(1, modalQty - 1))}
                  className="w-8 h-8 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center font-bold"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center font-bold text-sm">{modalQty}</span>
                <button
                  type="button"
                  onClick={() => setModalQty(modalQty + 1)}
                  className="w-8 h-8 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={confirmModalProduct}
                className="px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-extrabold shadow-md transition"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Sucesso com WhatsApp */}
      <OrderCreatedModalWithWhatsapp
        order={orderModalWhatsappData}
        isOpen={showWhatsappModal}
        onClose={() => setShowWhatsappModal(false)}
        onNewOrder={resetAllForms}
      />
    </div>
  )
}
