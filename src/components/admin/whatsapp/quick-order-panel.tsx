'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { Search, Plus, Minus, ShoppingCart, Send, User, Phone, MapPin, Trash2, X, ChevronRight, ChevronLeft, Navigation, History, Package, Clock, UtensilsCrossed } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency, getOrderStatusLabel, getPaymentMethodLabel } from '@/lib/utils'
import { getAvailableComplements, getAvailableFlavors, isProductSoldOut } from '@/lib/product-availability'

interface Product {
  id: string
  name: string
  price: number
  image: string | null
  active: boolean
  type: 'simples' | 'variavel'
  maxFlavors: number
  category: { name: string }
  extras: { extra: { id: string; name: string; price: number } }[]
  flavors: { id: string; name: string; price: number | null; active: boolean }[]
  complements: { complement: { id: string; name: string; active: boolean } }[]
}

interface CartItem {
  product: Product
  quantity: number
  observations: string
  extras: { extraId: string; name: string; price: number; quantity: number }[]
  flavors: string[]
  complements: string[]
}

interface Props {
  contact: { id: string; name: string | null; phone: string } | null
}

interface ContactOrder {
  id: string
  orderNumber: number
  status: string
  paymentMethod: string
  subtotal: number
  deliveryFee: number
  total: number
  createdAt: string
  items: { id: string; quantity: number; product: { name: string } }[]
}

interface DeliveryZoneInfo {
  id: string
  name: string
  fee: number
}

const AdminMapPicker = dynamic(() => import('./AdminMapPicker'), { ssr: false })

export function QuickOrderPanel({ contact }: Props) {
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [cart, setCart] = useState<CartItem[]>([])
  const [step, setStep] = useState<'products' | 'checkout'>('products')

  // Product detail modal (for extras/obs/flavors/complements)
  const [modalProduct, setModalProduct] = useState<Product | null>(null)
  const [modalExtras, setModalExtras] = useState<{ extraId: string; name: string; price: number; quantity: number }[]>([])
  const [modalObs, setModalObs] = useState('')
  const [modalFlavors, setModalFlavors] = useState<string[]>([])
  const [modalComplements, setModalComplements] = useState<string[]>([])

  // Checkout fields
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  // Address broken into parts
  const [addressStreet, setAddressStreet] = useState('')
  const [addressNumber, setAddressNumber] = useState('')
  const [addressNeighborhood, setAddressNeighborhood] = useState('')
  const [addressReference, setAddressReference] = useState('')
  const [customerLat, setCustomerLat] = useState<number | null>(null)
  const [customerLng, setCustomerLng] = useState<number | null>(null)
  const [deliveryZone, setDeliveryZone] = useState<DeliveryZoneInfo | null>(null)
  const [showMap, setShowMap] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [checkingZone, setCheckingZone] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('pix')
  const [orderType, setOrderType] = useState<'delivery' | 'local'>('delivery')
  const [loading, setLoading] = useState(false)
  const [previousAddresses, setPreviousAddresses] = useState<{
    customerAddress: string
    addressNumber: string | null
    reference: string | null
    customerLat: number | null
    customerLng: number | null
  }[]>([])

  // Tabs for contact orders
  const [activeTab, setActiveTab] = useState<'criar' | 'historico' | 'andamento'>('criar')
  const [contactOrders, setContactOrders] = useState<ContactOrder[]>([])
  const [loadingOrders, setLoadingOrders] = useState(false)

  useEffect(() => {
    fetchProducts()
  }, [])

  useEffect(() => {
    if (contact) {
      setCustomerName(contact.name || '')
      setCustomerPhone(contact.phone || '')
      // Fetch previous addresses for this customer
      fetchPreviousAddresses(contact.phone)
      fetchContactOrders(contact.phone)
      setActiveTab('criar')
    } else {
      setContactOrders([])
      setActiveTab('criar')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contact])

  const fetchPreviousAddresses = async (phone: string) => {
    try {
      const res = await fetch(`/api/admin/orders/addresses?phone=${encodeURIComponent(phone)}`)
      if (res.ok) {
        const data = await res.json()
        setPreviousAddresses(data)
      }
    } catch { /* ignore */ }
  }

  const fetchContactOrders = async (phone: string) => {
    setLoadingOrders(true)
    try {
      const res = await fetch(`/api/admin/orders?phone=${encodeURIComponent(phone)}`)
      if (res.ok) setContactOrders(await res.json())
    } catch { /* ignore */ } finally {
      setLoadingOrders(false)
    }
  }

  const fetchProducts = async () => {
    const res = await fetch('/api/admin/products')
    if (res.ok) setProducts(await res.json())
  }

  const checkDeliveryZone = async (lat: number, lng: number): Promise<boolean> => {
    setCheckingZone(true)
    try {
      const res = await fetch(`/api/public/delivery-zone?lat=${lat}&lng=${lng}`)
      const data = await res.json().catch(() => ({}))

      if (res.ok && data.zone) {
        setDeliveryZone(data.zone)
        return true
      }

      setDeliveryZone(null)
      toast.error(data.error || data.message || 'Local fora da área de entrega.')
      return false
    } catch {
      setDeliveryZone(null)
      toast.error('Erro ao verificar zona de entrega.')
      return false
    } finally {
      setCheckingZone(false)
    }
  }

  const openProductModal = (product: Product) => {
    if (isProductSoldOut(product)) {
      toast.error('Produto esgotado no momento')
      return
    }

    const hasExtras = product.extras.length > 0
    const isVariable = product.type === 'variavel' && getAvailableFlavors(product.flavors).length > 0
    const hasComplements = getAvailableComplements(product.complements).length > 0
    if (hasExtras || isVariable || hasComplements) {
      setModalProduct(product)
      setModalExtras(product.extras.map((e) => ({ extraId: e.extra.id, name: e.extra.name, price: e.extra.price, quantity: 0 })))
      setModalFlavors([])
      setModalComplements([])
      setModalObs('')
    } else {
      addDirectToCart(product, [], '', [], [])
    }
  }

  const addDirectToCart = (product: Product, extras: CartItem['extras'], obs: string, flavors: string[], complements: string[]) => {
    setCart((prev) => {
      if (extras.length === 0 && !obs && flavors.length === 0 && complements.length === 0) {
        const existing = prev.find((c) => c.product.id === product.id && c.extras.length === 0 && !c.observations && c.flavors.length === 0 && c.complements.length === 0)
        if (existing) {
          return prev.map((c) => c === existing ? { ...c, quantity: c.quantity + 1 } : c)
        }
      }
      return [...prev, { product, quantity: 1, observations: obs, extras, flavors, complements }]
    })
  }

  const handleModalAdd = () => {
    if (!modalProduct) return
    if (modalSoldOut) {
      toast.error('Produto esgotado no momento')
      return
    }
    const isVariable = modalProduct.type === 'variavel' && modalAvailableFlavors.length > 0
    if (isVariable && modalFlavors.length === 0) {
      toast.error('Selecione pelo menos 1 sabor')
      return
    }
    const selectedExtras = modalExtras.filter((e) => e.quantity > 0)
    addDirectToCart(modalProduct, selectedExtras, modalObs, modalFlavors, modalComplements)
    setModalProduct(null)
  }

  // keep old name for backwards compat
  const addToCart = openProductModal

  const modalAvailableFlavors = modalProduct ? getAvailableFlavors(modalProduct.flavors) : []
  const modalAvailableComplements = modalProduct ? getAvailableComplements(modalProduct.complements) : []
  const modalSoldOut = modalProduct ? isProductSoldOut(modalProduct) : false

  const geocodeAddress = async () => {
    const parts = [addressStreet, addressNumber, addressNeighborhood].filter(Boolean).join(', ')
    if (!parts) return
    setGeocoding(true)
    try {
      const res = await fetch(`/api/public/geocode?address=${encodeURIComponent(parts)}`)
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        toast.error(data.error || 'Endereço não encontrado, ajuste o pin manualmente')
        setShowMap(true)
        return
      }

      if (data.lat && data.lng) {
        setCustomerLat(data.lat)
        setCustomerLng(data.lng)
        setShowMap(true)
      } else {
        toast.error('Endereço não encontrado, ajuste o pin manualmente')
        setShowMap(true)
      }
    } catch {
      setShowMap(true)
    } finally {
      setGeocoding(false)
    }
  }

  const handleConfirmLocation = async () => {
    if (customerLat == null || customerLng == null) {
      toast.error('Selecione a localização no mapa')
      return
    }

    const zoneMatched = await checkDeliveryZone(customerLat, customerLng)
    if (zoneMatched) {
      setShowMap(false)
    }
  }

  const updateCartQuantity = (index: number, delta: number) => {
    setCart((prev) => {
      const updated = [...prev]
      updated[index].quantity += delta
      if (updated[index].quantity <= 0) updated.splice(index, 1)
      return updated
    })
  }

  const removeFromCart = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index))
  }

  const subtotal = cart.reduce((sum, item) => {
    const extrasTotal = item.extras.reduce((s, e) => s + e.price * e.quantity, 0)
    let basePrice = item.product.price
    // For variable products, use highest selected flavor price
    if (item.product.type === 'variavel' && item.flavors.length > 0) {
      const flavorPrices = item.flavors
        .map((fn) => item.product.flavors.find((f) => f.name === fn)?.price)
        .filter((p): p is number => p != null)
      if (flavorPrices.length > 0) basePrice = Math.max(...flavorPrices)
    }
    return sum + (basePrice + extrasTotal) * item.quantity
  }, 0)

  const deliveryFee = orderType === 'delivery' ? (deliveryZone?.fee ?? 0) : 0
  const total = subtotal + deliveryFee

  const handleCreateOrder = async () => {
    if (!customerName || !customerPhone) {
      toast.error('Preencha nome e telefone')
      return
    }
    if (cart.length === 0) {
      toast.error('Adicione itens ao pedido')
      return
    }

    if (orderType === 'delivery') {
      if (customerLat == null || customerLng == null) {
        toast.error('Ajuste o pin no mapa para calcular a taxa de entrega')
        setShowMap(true)
        return
      }
      if (!deliveryZone) {
        toast.error('Confirme a localização no mapa para validar a zona de entrega')
        setShowMap(true)
        return
      }
    }

    const customerAddress = [addressStreet, addressNeighborhood].filter(Boolean).join(', ')

    setLoading(true)
    try {
      const res = await fetch('/api/admin/orders/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerAddress,
          addressNumber: addressNumber || null,
          reference: addressReference || null,
          customerLat,
          customerLng,
          deliveryZoneId: orderType === 'delivery' ? deliveryZone?.id : null,
          deliveryFee,
          paymentMethod,
          type: orderType,
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            observations: item.observations,
            extras: item.extras.map((e) => ({
              extraId: e.extraId,
              quantity: e.quantity,
            })),
            flavors: item.flavors,
            complements: item.complements,
          })),
        }),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success(`Pedido #${data.orderNumber} criado!`)
        setCart([])
        setStep('products')
        setAddressStreet('')
        setAddressNumber('')
        setAddressNeighborhood('')
        setAddressReference('')
        setCustomerLat(null)
        setCustomerLng(null)
        setDeliveryZone(null)
        setShowMap(false)

        // Refresh this contact's order history
        if (contact) fetchContactOrders(contact.phone)

        // Optionally send WhatsApp message
        if (contact) {
          const msg = `✅ *Pedido #${data.orderNumber} criado!*\nTotal: ${formatCurrency(data.total)}\nStatus: Em Preparo`
          await fetch('/api/whatsapp/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contactId: contact.id, content: msg }),
          }).catch(() => {})
        }
      } else {
        const data = await res.json()
        toast.error(data.error || 'Erro ao criar pedido')
      }
    } catch {
      toast.error('Erro ao processar pedido')
    } finally {
      setLoading(false)
    }
  }

  const categories = [...new Set(products.map((p) => p.category.name))].sort((a, b) => a.localeCompare(b))

  const filtered = products.filter((p) => {
    const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase())
    const matchCat = !selectedCategory || p.category.name === selectedCategory
    return matchSearch && matchCat
  })

  const catalogMode: 'categories' | 'products' = search || selectedCategory ? 'products' : 'categories'

  const ACTIVE_STATUSES = ['novo', 'em_preparo', 'em_rota', 'pronto_retirada']
  const DONE_STATUSES   = ['entregue', 'cancelado']
  const activeOrders  = contactOrders.filter(o => ACTIVE_STATUSES.includes(o.status))
  const historyOrders = contactOrders.filter(o => DONE_STATUSES.includes(o.status))

  const statusColor = (s: string) => {
    if (s === 'novo')        return 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
    if (s === 'em_preparo')  return 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300'
    if (s === 'em_rota')     return 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300'
    if (s === 'pronto_retirada') return 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300'
    if (s === 'entregue')    return 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
    return 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
  }

  return (
    <div className="flex flex-col h-full">
      {/* Contact info bar */}
      {contact && (
        <div className="bg-primary-600/10 dark:bg-primary-900/20 border-b border-primary-200 dark:border-primary-800/40 px-4 py-2 flex items-center gap-2">
          <User className="w-4 h-4 text-primary-600" />
          <span className="text-sm font-medium text-primary-700 dark:text-primary-400">
            {contact.name || contact.phone}
          </span>
        </div>
      )}

      {/* Tab bar — only when contact is selected */}
      {contact && (
        <div className="flex border-b dark:border-gray-700 bg-white dark:bg-gray-900">
          {(['criar', 'historico', 'andamento'] as const)
            .filter(t => t !== 'andamento' || activeOrders.length > 0)
            .map(t => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`flex-1 py-2 text-xs font-semibold transition-colors relative ${
                  activeTab === t
                    ? 'text-primary-600 border-b-2 border-primary-600'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                {t === 'criar'     && 'Criar Pedido'}
                {t === 'historico' && 'Histórico'}
                {t === 'andamento' && (
                  <span className="flex items-center justify-center gap-1">
                    Em Andamento
                    <span className="inline-flex items-center justify-center w-4 h-4 text-[10px] font-bold rounded-full bg-orange-500 text-white">{activeOrders.length}</span>
                  </span>
                )}
              </button>
            ))
          }
        </div>
      )}

      {(!contact || activeTab === 'criar') && (step === 'products' ? (
        <>
          {/* Search bar */}
          <div className="border-b p-2.5 dark:border-gray-700">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-500" />
              <input
                type="text"
                placeholder="Buscar produto..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setSelectedCategory(null) }}
                className="input pl-9 text-sm"
              />
            </div>
          </div>

          {/* Category header when browsing */}
          {catalogMode === 'products' && selectedCategory && (
            <div className="flex items-center gap-2 px-3 py-2 border-b dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60">
              <button
                onClick={() => setSelectedCategory(null)}
                className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-medium"
              >
                <ChevronLeft className="w-4 h-4" />
                Categorias
              </button>
              <span className="text-xs text-gray-400">/</span>
              <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{selectedCategory}</span>
            </div>
          )}

          {/* Catalog area */}
          <div className="flex-1 overflow-y-auto">
            {catalogMode === 'categories' ? (
              /* === Category cards grid === */
              <div className="grid grid-cols-2 gap-2 p-2.5">
                {categories.map((cat) => {
                  const catProducts = products.filter((p) => p.category.name === cat)
                  const thumb = catProducts.find((p) => p.image)?.image
                  return (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className="group relative flex aspect-[0.84] flex-col items-center justify-end overflow-hidden rounded-lg border border-gray-200 bg-gray-100 shadow-sm transition-all hover:border-primary-500 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-primary-500"
                    >
                      {thumb ? (
                        <img src={thumb} alt={cat} className="absolute inset-0 h-full w-full object-contain transition-transform duration-300 group-hover:scale-105" />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-700 dark:to-gray-600">
                          <UtensilsCrossed className="w-8 h-8 text-gray-400 dark:text-gray-500" />
                        </div>
                      )}
                      <div className="relative w-full bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5">
                        <p className="truncate text-[11px] font-bold leading-tight text-white">{cat}</p>
                        <p className="text-[9px] text-white/70">{catProducts.length} produto{catProducts.length !== 1 ? 's' : ''}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            ) : (
              /* === Product cards with photos === */
              <div className="space-y-2 p-2.5">
                {filtered.map((product) => {
                  const soldOut = isProductSoldOut(product)
                  return (
                    <div
                      key={product.id}
                      className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${soldOut ? 'bg-gray-100 dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 opacity-70' : 'bg-gray-50 dark:bg-gray-800 border-gray-100 dark:border-gray-700 hover:border-primary-400 dark:hover:border-primary-500'}`}
                    >
                      <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-gray-200 dark:bg-gray-700">
                        {product.image ? (
                          <img src={product.image} alt={product.name} className="w-full h-full object-contain" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <UtensilsCrossed className="w-5 h-5 text-gray-400" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-[13px] font-semibold leading-tight text-gray-900 dark:text-white">{product.name}</p>
                        {search && <p className="text-[11px] text-gray-400 dark:text-gray-500">{product.category.name}</p>}
                        <div className="flex items-center gap-2 mt-0.5">
                          <p className={`text-sm font-bold ${soldOut ? 'text-red-500 dark:text-red-400' : 'text-primary-600'}`}>{formatCurrency(product.price)}</p>
                          {soldOut && <span className="text-[11px] font-medium text-red-500 dark:text-red-400">Esgotado</span>}
                        </div>
                      </div>
                      <button
                        onClick={() => addToCart(product)}
                        disabled={soldOut}
                        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary-600 text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:dark:bg-gray-700"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
                {filtered.length === 0 && (
                  <p className="text-center text-sm text-gray-400 dark:text-gray-500 py-8">Nenhum produto encontrado</p>
                )}
              </div>
            )}
          </div>

          {/* Cart summary */}
          {cart.length > 0 && (
            <div className="border-t bg-white p-2.5 dark:bg-gray-900">
              <div className="mb-3 max-h-36 space-y-2 overflow-y-auto">
                {cart.map((item, index) => (
                  <div key={index} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => updateCartQuantity(index, -1)}
                          className="w-6 h-6 rounded border text-xs flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-medium">{item.quantity}</span>
                        <button
                          onClick={() => updateCartQuantity(index, 1)}
                          className="w-6 h-6 rounded border text-xs flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="truncate block">{item.product.name}</span>
                        {item.flavors.length > 0 && (
                          <span className="block text-xs text-purple-500 dark:text-purple-400 truncate">Sabores: {item.flavors.join(', ')}</span>
                        )}
                        {item.extras.filter(e => e.quantity > 0).map((e, i) => (
                          <span key={i} className="block text-xs text-gray-400 dark:text-gray-500 truncate">+ {e.quantity}× {e.name}</span>
                        ))}
                        {item.complements.length > 0 && (
                          <span className="block text-xs text-teal-500 dark:text-teal-400 truncate">🧩 {item.complements.join(', ')}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {formatCurrency((item.product.price + item.extras.reduce((s, e) => s + e.price * e.quantity, 0)) * item.quantity)}
                      </span>
                      <button onClick={() => removeFromCart(index)} className="text-red-400 hover:text-red-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mb-3 flex items-center justify-between text-base font-bold">
                <span>Total:</span>
                <span className="text-primary-600">{formatCurrency(subtotal)}</span>
              </div>

              <button
                onClick={() => setStep('checkout')}
                className="btn-primary w-full"
              >
                <ShoppingCart className="w-4 h-4 mr-2" />
                Finalizar ({cart.length} itens)
              </button>
            </div>
          )}
        </>
      ) : (
        /* Checkout Step */
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <button
            onClick={() => setStep('products')}
            className="text-sm text-primary-600 hover:underline"
          >
            ← Voltar aos produtos
          </button>

          <div>
            <label className="label flex items-center gap-1">
              <User className="w-4 h-4" /> Nome *
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="input"
              placeholder="Nome do cliente"
            />
          </div>

          <div>
            <label className="label flex items-center gap-1">
              <Phone className="w-4 h-4" /> Telefone *
            </label>
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="input"
              placeholder="(99) 99999-9999"
            />
          </div>

          {/* Order type */}
          <div>
            <label className="label">Tipo do Pedido</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setOrderType('delivery')}
                className={`p-2 rounded-lg border text-sm font-medium ${
                  orderType === 'delivery' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-gray-200 dark:border-gray-700'
                }`}
              >
                🛵 Delivery
              </button>
              <button
                onClick={() => setOrderType('local')}
                className={`p-2 rounded-lg border text-sm font-medium ${
                  orderType === 'local' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-gray-200 dark:border-gray-700'
                }`}
              >
                🍽️ Local
              </button>
            </div>
          </div>

          {orderType === 'delivery' && (
            <div className="space-y-2">
              <label className="label flex items-center gap-1">
                <MapPin className="w-4 h-4" /> Endereço de Entrega
              </label>

              {/* Previous addresses */}
              {previousAddresses.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                    <History className="w-3 h-3" /> Endereços anteriores
                  </p>
                  {previousAddresses.map((addr, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        const parts = addr.customerAddress.split(',').map((s: string) => s.trim())
                        setAddressStreet(parts[0] || addr.customerAddress)
                        setAddressNeighborhood(parts[1] || '')
                        setAddressNumber(addr.addressNumber || '')
                        setAddressReference(addr.reference || '')
                        if (addr.customerLat && addr.customerLng) {
                          setCustomerLat(addr.customerLat)
                          setCustomerLng(addr.customerLng)
                          setShowMap(true)
                        }
                      }}
                      className="w-full text-left p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-primary-300 hover:bg-primary-50 transition-colors text-xs"
                    >
                      <span className="font-medium text-gray-800 dark:text-gray-100">{addr.customerAddress}</span>
                      {addr.addressNumber && <span className="text-gray-500 dark:text-gray-400">, {addr.addressNumber}</span>}
                      {addr.reference && <span className="text-gray-400 dark:text-gray-500 block">Ref: {addr.reference}</span>}
                    </button>
                  ))}
                </div>
              )}

              <input
                type="text"
                value={addressStreet}
                onChange={(e) => {
                  setAddressStreet(e.target.value)
                  setCustomerLat(null)
                  setCustomerLng(null)
                  setDeliveryZone(null)
                }}
                className="input"
                placeholder="Rua / Avenida / Bairro"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={addressNumber}
                  onChange={(e) => {
                    setAddressNumber(e.target.value)
                    setCustomerLat(null)
                    setCustomerLng(null)
                    setDeliveryZone(null)
                  }}
                  className="input"
                  placeholder="Número *"
                />
                <input
                  type="text"
                  value={addressNeighborhood}
                  onChange={(e) => {
                    setAddressNeighborhood(e.target.value)
                    setCustomerLat(null)
                    setCustomerLng(null)
                    setDeliveryZone(null)
                  }}
                  className="input"
                  placeholder="Bairro"
                />
              </div>

              <input
                type="text"
                value={addressReference}
                onChange={(e) => setAddressReference(e.target.value)}
                className="input"
                placeholder="Referência (opcional) — casa amarela, próximo ao mercado..."
              />

              {/* Map button */}
              <button
                type="button"
                onClick={() => {
                  if (customerLat != null && customerLng != null) {
                    setShowMap(true)
                    return
                  }
                  geocodeAddress()
                }}
                disabled={geocoding || !addressStreet}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-primary-300 bg-primary-50 text-primary-700 text-sm font-medium hover:bg-primary-100 transition-colors disabled:opacity-50"
              >
                {geocoding ? (
                  <><div className="w-4 h-4 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" /> Buscando...</>
                ) : (
                  <><Navigation className="w-4 h-4" /> {customerLat ? '✓ Pin ajustado — ver mapa' : 'Ajustar pin no mapa'}</>
                )}
              </button>

              {/* Map picker modal */}
              {showMap && (
                <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
                  <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-lg flex flex-col shadow-2xl" style={{ height: 480 }}>
                    <div className="flex items-center justify-between px-4 py-3 border-b">
                      <div>
                        <h3 className="font-bold text-gray-900 dark:text-white">Ajustar localização</h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Arraste o pin ou clique no mapa para reposicionar</p>
                      </div>
                      <button onClick={() => setShowMap(false)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full">
                        <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                      </button>
                    </div>
                    <div className="flex-1 relative">
                      <AdminMapPicker
                        lat={customerLat ?? -8.485794}
                        lng={customerLng ?? -36.236579}
                        onChange={(la, ln) => { setCustomerLat(la); setCustomerLng(ln) }}
                      />
                    </div>
                    {customerLat && (
                      <div className="px-4 py-2 bg-gray-50 dark:bg-gray-800 border-t text-xs text-gray-500 dark:text-gray-400 font-mono">
                        {customerLat.toFixed(6)}, {customerLng?.toFixed(6)}
                      </div>
                    )}
                    <div className="p-3 border-t">
                      <button
                        onClick={handleConfirmLocation}
                        disabled={checkingZone}
                        className="btn-primary w-full"
                      >
                        {checkingZone ? 'Validando zona...' : 'Confirmar localização'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="label">Pagamento</label>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="input">
              <option value="pix">PIX</option>
              <option value="dinheiro">Dinheiro</option>
              <option value="cartao_credito">Cartão Crédito</option>
              <option value="cartao_debito">Cartão Débito</option>
            </select>
          </div>

          {/* Order summary */}
          <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 space-y-1">
            {cart.map((item, i) => (
              <div key={i} className="flex justify-between text-sm">
                <span>{item.quantity}x {item.product.name}</span>
                <span>{formatCurrency(item.product.price * item.quantity)}</span>
              </div>
            ))}
            {orderType === 'delivery' && deliveryZone && (
              <div className="text-xs text-gray-500 dark:text-gray-400 pt-1">
                Zona <span className="font-medium text-gray-700 dark:text-gray-200">{deliveryZone.name}</span>
                {' • '}Taxa {formatCurrency(deliveryZone.fee)}
              </div>
            )}
            <div className="border-t pt-2 mt-2 flex justify-between text-sm">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            {orderType === 'delivery' && (
              <div className="flex justify-between text-sm">
                <span>Taxa de entrega</span>
                <span>{formatCurrency(deliveryFee)}</span>
              </div>
            )}
            <div className="border-t pt-2 mt-2 flex justify-between font-bold">
              <span>Total</span>
              <span className="text-primary-600">{formatCurrency(total)}</span>
            </div>
          </div>

          <button
            onClick={handleCreateOrder}
            disabled={loading}
            className="btn-primary w-full py-2.5"
          >
            <Send className="w-4 h-4 mr-2" />
            {loading ? 'Criando...' : 'Criar Pedido'}
          </button>
        </div>
      ))}

      {/* Histórico Tab */}
      {contact && activeTab === 'historico' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loadingOrders ? (
            <div className="text-center py-8 text-gray-400 text-sm">Carregando...</div>
          ) : historyOrders.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <Clock className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Nenhum pedido finalizado</p>
            </div>
          ) : historyOrders.map(order => (
            <div key={order.id} className="border border-gray-200 dark:border-gray-700 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-gray-900 dark:text-white">#{order.orderNumber}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(order.status)}`}>
                  {getOrderStatusLabel(order.status)}
                </span>
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
                {order.items.map((item, i) => (
                  <p key={i}>{item.quantity}× {item.product.name}</p>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 dark:text-gray-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(order.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="font-bold text-primary-600">{formatCurrency(order.total)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Em Andamento Tab */}
      {contact && activeTab === 'andamento' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeOrders.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <Package className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Nenhum pedido em andamento</p>
            </div>
          ) : activeOrders.map(order => (
            <div key={order.id} className="border-2 border-orange-300 dark:border-orange-700 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-gray-900 dark:text-white">#{order.orderNumber}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(order.status)}`}>
                  {getOrderStatusLabel(order.status)}
                </span>
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
                {order.items.map((item, i) => (
                  <p key={i}>{item.quantity}× {item.product.name}</p>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 dark:text-gray-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(order.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="font-bold text-primary-600">{formatCurrency(order.total)}</span>
              </div>
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
                {getPaymentMethodLabel(order.paymentMethod)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Detail Modal */}
      {modalProduct && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[90vh] flex flex-col shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b dark:border-gray-700">
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">{modalProduct.name}</h3>
                <p className="text-sm text-primary-600 font-medium">{formatCurrency(modalProduct.price)}</p>
              </div>
              <button onClick={() => setModalProduct(null)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full">
                <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {/* Flavors (variable products) */}
              {modalProduct.type === 'variavel' && modalProduct.flavors.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-purple-500 uppercase tracking-wide mb-2">
                    Sabores (até {modalProduct.maxFlavors}) — {modalFlavors.length}/{modalProduct.maxFlavors}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {modalProduct.flavors.map((flavor) => {
                      const isSelected = modalFlavors.includes(flavor.name)
                      const isAvailable = flavor.active !== false
                      return (
                        <button
                          key={flavor.id}
                          type="button"
                          onClick={() => {
                            if (!isAvailable) return
                            setModalFlavors((prev) => {
                              if (isSelected) return prev.filter((n) => n !== flavor.name)
                              if (prev.length >= modalProduct.maxFlavors) {
                                toast.error(`Máximo ${modalProduct.maxFlavors} sabor(es)`)
                                return prev
                              }
                              return [...prev, flavor.name]
                            })
                          }}
                          disabled={!isAvailable}
                          className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors ${
                            !isAvailable
                              ? 'border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500 bg-gray-50 dark:bg-gray-800 cursor-not-allowed'
                              : isSelected
                              ? 'border-purple-400 bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400'
                              : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}
                        >
                          {flavor.name}
                          {flavor.price != null && <span className="ml-1 text-xs opacity-70">{formatCurrency(flavor.price)}</span>}
                          {!isAvailable && <span className="ml-1 text-[11px] opacity-70">indisponível</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Complements */}
              {modalAvailableComplements.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-teal-500 uppercase tracking-wide">Complementos</p>
                    <button
                      type="button"
                      onClick={() => {
                        const allNames = modalAvailableComplements.map((c) => c.complement.name)
                        setModalComplements((prev) => prev.length === allNames.length ? [] : allNames)
                      }}
                      className="text-xs text-teal-600 hover:text-teal-700 font-medium"
                    >
                      {modalComplements.length === modalAvailableComplements.length ? '✕ Desmarcar' : '✓ Todos'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {modalAvailableComplements.map((pc) => {
                      const isSelected = modalComplements.includes(pc.complement.name)
                      return (
                        <button
                          key={pc.complement.id}
                          type="button"
                          onClick={() => {
                            setModalComplements((prev) =>
                              isSelected ? prev.filter((n) => n !== pc.complement.name) : [...prev, pc.complement.name]
                            )
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors ${
                            isSelected
                              ? 'border-teal-400 bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400'
                              : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}
                        >
                          {pc.complement.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Extras */}
              {modalProduct.extras.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Adicionais</p>
                  <div className="space-y-2">
                    {modalExtras.map((extra, idx) => (
                      <div key={extra.extraId} className="flex items-center justify-between p-2.5 bg-gray-50 dark:bg-gray-800 rounded-lg">
                        <div>
                          <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{extra.name}</p>
                          <p className="text-xs text-green-600">+ {formatCurrency(extra.price)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setModalExtras((prev) => prev.map((e, i) => i === idx ? { ...e, quantity: Math.max(0, e.quantity - 1) } : e))}
                            className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-sm font-medium">{extra.quantity}</span>
                          <button
                            onClick={() => setModalExtras((prev) => prev.map((e, i) => i === idx ? { ...e, quantity: e.quantity + 1 } : e))}
                            className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Observations */}
              <div>
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Observações</p>
                <textarea
                  value={modalObs}
                  onChange={(e) => setModalObs(e.target.value)}
                  placeholder="Ex: sem cebola, ponto médio..."
                  rows={2}
                  className="input resize-none text-sm"
                />
              </div>

              {/* Price summary */}
              {modalExtras.some((e) => e.quantity > 0) && (
                <div className="bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-400">Base</span>
                    <span className="text-gray-900 dark:text-gray-100">{formatCurrency(modalProduct.price)}</span>
                  </div>
                  {modalExtras.filter((e) => e.quantity > 0).map((e) => (
                    <div key={e.extraId} className="flex justify-between text-sm">
                      <span className="text-gray-600 dark:text-gray-400">{e.name} ×{e.quantity}</span>
                      <span className="text-gray-900 dark:text-gray-100">+ {formatCurrency(e.price * e.quantity)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-bold border-t border-gray-300 dark:border-gray-600 mt-2 pt-2 text-gray-900 dark:text-white">
                    <span>Total</span>
                    <span className="text-primary-600">
                      {formatCurrency(modalProduct.price + modalExtras.reduce((s, e) => s + e.price * e.quantity, 0))}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t">
              <button
                onClick={handleModalAdd}
                className="btn-primary w-full py-3 flex items-center justify-center gap-2"
              >
                <ShoppingCart className="w-4 h-4" />
                Adicionar ao Carrinho
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
