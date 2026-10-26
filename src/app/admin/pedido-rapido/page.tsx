'use client'

import { useState, useEffect } from 'react'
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
} from 'lucide-react'
import { AdminLayout } from '@/components/admin/admin-layout'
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

export default function PedidoRapidoPage() {
  const router = useRouter()
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Modalidade de Pedido: Balcão vs Delivery
  const [orderType, setOrderType] = useState<'retirada' | 'delivery'>('retirada')

  const toggleCategory = (catId: string) => {
    setOpenCategories((prev) => ({ ...prev, [catId]: !prev[catId] }))
  }

  // Carrinho
  const [cart, setCart] = useState<CartItem[]>([])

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
  const [lastCreatedOrder, setLastCreatedOrder] = useState<{ orderNumber: number; total: number } | null>(null)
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
      if (catRes.ok) setCategories(await catRes.json())
      if (prodRes.ok) setProducts(await prodRes.json())
    } catch {
      toast.error('Erro ao carregar catálogo')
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
      // Produto simples sem opções adicionais: adiciona direto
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
        observations: modalObs,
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
  const currentDeliveryFee = orderType === 'delivery' ? deliveryData.deliveryFee : 0
  const grandTotal = cartTotal + currentDeliveryFee

  const resetAllForms = () => {
    setShowWhatsappModal(false)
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
        observations: observations.trim() || (isDelivery ? 'Pedido Rápido (Delivery)' : 'Pedido Rápido (Balcão)'),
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
        setLastCreatedOrder(data)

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
        toast.success(`Pedido #${data.orderNumber} criado e enviado para a cozinha!`, { duration: 4000 })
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

  const isSearching = search.trim().length > 0
  const normalizedSearch = search.trim().toLowerCase()

  return (
    <AdminLayout>
      <div className="space-y-6 pb-20 max-w-7xl mx-auto">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
          <div>
            <h1 className="text-xl font-black text-gray-900 dark:text-white flex items-center gap-2">
              <span className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
                <Zap className="w-5 h-5 fill-amber-500" />
              </span>
              Pedido Rápido (Balcão Express)
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Lançamento instantâneo sem vínculo com mesas. O pedido entra direto em <strong>Em Preparo</strong> e pode ser finalizado em <strong>Entregue</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Seletor de Modalidade: Balcão vs Delivery */}
            <div className="flex items-center p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
              <button
                type="button"
                onClick={() => setOrderType('retirada')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                  orderType === 'retirada'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                <span>⚡</span> Balcão / Retirada
              </button>
              <button
                type="button"
                onClick={() => setOrderType('delivery')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                  orderType === 'delivery'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                <span>🛵</span> Delivery
              </button>
            </div>

            <button
              onClick={() => router.push('/admin/pedidos')}
              className="px-4 py-2 text-xs font-bold rounded-xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
            >
              Ver Painel de Pedidos
            </button>
            <button
              onClick={fetchData}
              className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
              title="Atualizar cardápio"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Modal Sucesso */}
        {lastCreatedOrder && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 flex-shrink-0" />
              <div>
                <h3 className="font-extrabold text-emerald-600 dark:text-emerald-400 text-base">
                  Pedido #{lastCreatedOrder.orderNumber} Lançado com Sucesso!
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  Total: <strong>{formatCurrency(lastCreatedOrder.total)}</strong> • O pedido já foi emitido para a cozinha e está disponível no painel de pedidos.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => router.push('/admin/pedidos')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
              >
                Ir para o Painel <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setLastCreatedOrder(null)}
                className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Grid Principal: Cardápio à Esquerda, Checkout à Direita */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cardápio (7 colunas no desktop) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Barra de Busca e Categorias */}
            {/* Barra de Busca Dinâmica */}
            <div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar produto por nome..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-9 py-2.5 bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-semibold text-gray-900 dark:text-white outline-none focus:border-primary-500"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-white text-xs"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {isSearching && (
                <p className="text-[11px] text-primary-600 dark:text-primary-400 font-bold px-1">
                  Exibindo resultados para "{search}"
                </p>
              )}
            </div>

            {/* Sanfona de Categorias com Produtos */}
            <div className="space-y-3">
              {categories.map((cat) => {
                const catProducts = products.filter((p) => {
                  if (p.categoryId !== cat.id) return false
                  if (isSearching) {
                    const nameMatch = p.name.toLowerCase().includes(normalizedSearch)
                    const descMatch = p.description && p.description.toLowerCase().includes(normalizedSearch)
                    return nameMatch || descMatch
                  }
                  return true
                })

                if (isSearching && catProducts.length === 0) return null

                const isOpen = isSearching ? catProducts.length > 0 : !!openCategories[cat.id]

                return (
                  <div
                    key={cat.id}
                    className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm overflow-hidden transition-all"
                  >
                    {/* Cabeçalho Sanfona */}
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className="w-full p-2.5 px-3.5 flex items-center justify-between hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-xs flex-shrink-0">
                          🍽️
                        </div>
                        <div>
                          <h3 className="font-bold text-xs text-gray-900 dark:text-white leading-tight">
                            {cat.name}
                          </h3>
                          <span className="text-[10px] text-gray-500 dark:text-gray-400 font-medium">
                            {catProducts.length} {catProducts.length === 1 ? 'produto' : 'produtos'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 font-bold border border-gray-200 dark:border-gray-700">
                          {catProducts.length}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                        )}
                      </div>
                    </button>

                    {/* Corpo Sanfona */}
                    {isOpen && (
                      <div className="p-4 pt-0 border-t border-gray-50 dark:border-gray-800/60">
                        {catProducts.length === 0 ? (
                          <p className="text-center py-6 text-xs text-gray-400">Nenhum produto nesta categoria</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                            {catProducts.map((product) => {
                              const inCart = cart.filter((c) => c.product.id === product.id).reduce((s, c) => s + c.quantity, 0)
                              return (
                                <div
                                  key={product.id}
                                  onClick={() => openProductModal(product)}
                                  className="bg-gray-50/70 dark:bg-gray-800/60 p-3 rounded-xl border border-gray-100 dark:border-gray-700/60 hover:border-primary-500/50 hover:shadow-md transition cursor-pointer flex gap-3 items-center group relative overflow-hidden"
                                >
                                  {product.image ? (
                                    <img
                                      src={product.image}
                                      alt={product.name}
                                      className="w-16 h-16 rounded-xl object-cover flex-shrink-0 bg-gray-100 dark:bg-gray-800"
                                    />
                                  ) : (
                                    <div className="w-16 h-16 rounded-xl bg-gray-200/60 dark:bg-gray-700/60 flex items-center justify-center text-xl flex-shrink-0">
                                      🍽️
                                    </div>
                                  )}

                                  <div className="flex-1 min-w-0">
                                    <h4 className="font-bold text-xs sm:text-sm text-gray-900 dark:text-white truncate group-hover:text-primary-500 transition">
                                      {product.name}
                                    </h4>
                                    <p className="text-xs font-extrabold text-primary-600 dark:text-primary-400 mt-1">
                                      {formatCurrency(product.price)}
                                    </p>
                                  </div>

                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      openProductModal(product)
                                    }}
                                    className="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400 hover:bg-primary-600 hover:text-white transition flex items-center justify-center flex-shrink-0"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>

                                  {inCart > 0 && (
                                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full text-[10px] font-black bg-primary-600 text-white">
                                      {inCart}
                                    </span>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Checkout / Resumo (5 colunas no desktop) */}
          <div className="lg:col-span-5 space-y-4 sticky top-6">
            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
                <h3 className="font-extrabold text-sm text-gray-900 dark:text-white flex items-center gap-2">
                  <span>🛒</span> Itens do Pedido ({cart.reduce((s, c) => s + c.quantity, 0)})
                </h3>
                {cart.length > 0 && (
                  <button
                    onClick={() => setCart([])}
                    className="text-[11px] text-red-500 hover:underline font-semibold"
                  >
                    Limpar
                  </button>
                )}
              </div>

              {/* Lista do Carrinho */}
              {cart.length === 0 ? (
                <div className="py-8 text-center text-gray-400 text-xs">
                  Nenhum produto selecionado.<br />
                  Clique nos produtos ao lado para adicionar ao pedido.
                </div>
              ) : (
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {cart.map((item, index) => (
                    <div
                      key={index}
                      className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-bold text-gray-900 dark:text-white">
                        <span className="truncate flex-1 pr-2">
                          {item.quantity}x {item.product.name}
                        </span>
                        <span>{formatCurrency(item.totalPrice)}</span>
                      </div>

                      {/* Sabores / Adicionais / Obs */}
                      {item.flavors && item.flavors.length > 0 && (
                        <div className="text-[11px] text-gray-500 dark:text-gray-400">
                          Sabores: {item.flavors.join(', ')}
                        </div>
                      )}
                      {item.extras && item.extras.length > 0 && (
                        <div className="text-[11px] text-gray-500 dark:text-gray-400">
                          {item.extras.map((ex) => `+ ${ex.quantity}x ${ex.name}`).join(', ')}
                        </div>
                      )}
                      {item.complements && item.complements.length > 0 && (
                        <div className="text-[11px] text-gray-500 dark:text-gray-400">
                          {item.complements.map((c) => `+ ${c}`).join(', ')}
                        </div>
                      )}
                      {item.observations && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          OBS: {item.observations}
                        </div>
                      )}

                      {/* Controles de Quantidade */}
                      <div className="flex items-center justify-between pt-1 mt-1 border-t border-gray-200/60 dark:border-gray-700/60">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => updateCartQty(index, -1)}
                            className="w-6 h-6 rounded bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-gray-100"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center font-bold">{item.quantity}</span>
                          <button
                            onClick={() => updateCartQty(index, 1)}
                            className="w-6 h-6 rounded bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-gray-100"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          onClick={() => removeCartItem(index)}
                          className="text-gray-400 hover:text-red-500 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Informações do Cliente & Pagamento */}
              <div className="space-y-3 pt-3 border-t border-gray-100 dark:border-gray-800 text-xs">
                {orderType === 'delivery' ? (
                  <DeliveryAddressFormWithMap
                    data={deliveryData}
                    onChange={(upd) => setDeliveryData((prev) => ({ ...prev, ...upd }))}
                    disabled={submitting}
                  />
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">
                        Nome do Cliente (Opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: João, Balcão 1"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-900 dark:text-white outline-none focus:border-primary-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">
                        Telefone / WhatsApp (Opcional)
                      </label>
                      <input
                        type="tel"
                        placeholder="Ex: (51) 99999-9999"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-900 dark:text-white outline-none focus:border-primary-500 font-mono"
                      />
                    </div>
                  </div>
                )}

                {/* Forma de Pagamento */}
                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Forma de Pagamento
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { key: 'dinheiro', label: 'Dinheiro', icon: Banknote },
                      { key: 'pix', label: 'PIX', icon: QrCode },
                      { key: 'cartao_debito', label: 'Débito', icon: CreditCard },
                      { key: 'cartao_credito', label: 'Crédito', icon: CreditCard },
                    ].map((m) => {
                      const Icon = m.icon
                      const selected = paymentMethod === m.key
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setPaymentMethod(m.key as any)}
                          className={`p-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
                            selected
                              ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400'
                              : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{m.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Troco para (se dinheiro) */}
                {paymentMethod === 'dinheiro' && (
                  <div>
                    <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">
                      Troco para (R$)
                    </label>
                    <input
                      type="number"
                      placeholder="Ex: 50.00"
                      value={changeFor}
                      onChange={(e) => setChangeFor(e.target.value)}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-900 dark:text-white outline-none focus:border-primary-500"
                    />
                    {changeFor && parseFloat(changeFor) > grandTotal && (
                      <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 text-xs flex justify-between items-center font-bold">
                        <span className="text-amber-700 dark:text-amber-400">Troco a devolver:</span>
                        <span className="text-sm font-black text-amber-900 dark:text-amber-300">
                          {formatCurrency(parseFloat(changeFor) - grandTotal)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Observações Gerais */}
                <div>
                  <label className="block font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Observações do Pedido
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Sem cebola, embalagem para viagem"
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-900 dark:text-white outline-none focus:border-primary-500"
                  />
                </div>
              </div>

              {/* Total & Botão Finalizar */}
              <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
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
                  <span className="text-xl text-primary-600 dark:text-primary-400">
                    {formatCurrency(grandTotal)}
                  </span>
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={submitting || cart.length === 0}
                  className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-extrabold text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 active:scale-[0.98]"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" /> Lançando...
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 fill-white" /> Lançar Pedido ({orderType === 'delivery' ? 'Delivery' : 'Balcão'})
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Modal de Customização de Produto */}
        {modalProduct && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-gray-100 dark:border-gray-800 animate-in fade-in zoom-in-95 duration-150">
              <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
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
                  className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
                {/* Sabores */}
                {modalProduct.flavors && modalProduct.flavors.length > 0 && (
                  <div>
                    <label className="font-extrabold text-gray-800 dark:text-gray-200 block mb-2">
                      Escolha os Sabores (Máx: {modalProduct.maxFlavors})
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {modalProduct.flavors.map((fl) => {
                        const selected = modalFlavors.includes(fl.name)
                        return (
                          <button
                            key={fl.id}
                            type="button"
                            onClick={() => {
                              if (selected) {
                                setModalFlavors(modalFlavors.filter((s) => s !== fl.name))
                              } else {
                                if (modalFlavors.length < modalProduct.maxFlavors) {
                                  setModalFlavors([...modalFlavors, fl.name])
                                } else {
                                  toast.error(`Máximo de ${modalProduct.maxFlavors} sabores permitido`)
                                }
                              }
                            }}
                            className={`p-2 rounded-xl border text-left font-bold transition ${
                              selected
                                ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400'
                                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            {selected ? '✓ ' : '+ '}{fl.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Adicionais */}
                {modalProduct.extras && modalProduct.extras.length > 0 && (
                  <div>
                    <label className="font-extrabold text-gray-800 dark:text-gray-200 block mb-2">
                      Adicionais
                    </label>
                    <div className="space-y-2">
                      {modalProduct.extras.map(({ extra }) => {
                        const current = modalExtras.find((e) => e.extraId === extra.id)?.quantity || 0
                        return (
                          <div
                            key={extra.id}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800"
                          >
                            <div>
                              <div className="font-bold text-gray-900 dark:text-white">{extra.name}</div>
                              <div className="text-gray-500 text-[11px]">{formatCurrency(extra.price)}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (current > 0) {
                                    if (current === 1) {
                                      setModalExtras(modalExtras.filter((e) => e.extraId !== extra.id))
                                    } else {
                                      setModalExtras(
                                        modalExtras.map((e) =>
                                          e.extraId === extra.id ? { ...e, quantity: e.quantity - 1 } : e
                                        )
                                      )
                                    }
                                  }
                                }}
                                className="w-6 h-6 rounded bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center font-bold"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-5 text-center font-bold">{current}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const ex = modalExtras.find((e) => e.extraId === extra.id)
                                  if (ex) {
                                    setModalExtras(
                                      modalExtras.map((e) =>
                                        e.extraId === extra.id ? { ...e, quantity: e.quantity + 1 } : e
                                      )
                                    )
                                  } else {
                                    setModalExtras([
                                      ...modalExtras,
                                      { extraId: extra.id, name: extra.name, price: extra.price, quantity: 1 },
                                    ])
                                  }
                                }}
                                className="w-6 h-6 rounded bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 flex items-center justify-center font-bold"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Complementos */}
                {modalProduct.complements && modalProduct.complements.length > 0 && (
                  <div>
                    <label className="font-extrabold text-gray-800 dark:text-gray-200 block mb-2">
                      Complementos
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {modalProduct.complements.map(({ complement }) => {
                        const selected = modalComplements.includes(complement.name)
                        return (
                          <button
                            key={complement.id}
                            type="button"
                            onClick={() => {
                              if (selected) {
                                setModalComplements(modalComplements.filter((c) => c !== complement.name))
                              } else {
                                setModalComplements([...modalComplements, complement.name])
                              }
                            }}
                            className={`p-2 rounded-xl border text-left font-bold transition ${
                              selected
                                ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400'
                                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            {selected ? '✓ ' : '+ '}{complement.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Observações do Item */}
                <div>
                  <label className="font-extrabold text-gray-800 dark:text-gray-200 block mb-1">
                    Observações do Item
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Bem passado, sem molho"
                    value={modalObs}
                    onChange={(e) => setModalObs(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-900 dark:text-white outline-none focus:border-primary-500"
                  />
                </div>
              </div>

              {/* Rodapé do Modal */}
              <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between bg-gray-50 dark:bg-gray-950/40">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalQty(Math.max(1, modalQty - 1))}
                    className="w-8 h-8 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center font-bold"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center font-bold text-sm">{modalQty}</span>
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
                  className="px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-extrabold shadow-md shadow-primary-600/20 transition"
                >
                  Confirmar e Adicionar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal de Sucesso & WhatsApp */}
        <OrderCreatedModalWithWhatsapp
          order={orderModalWhatsappData}
          isOpen={showWhatsappModal}
          onClose={() => setShowWhatsappModal(false)}
          onNewOrder={resetAllForms}
        />
      </div>
    </AdminLayout>
  )
}
