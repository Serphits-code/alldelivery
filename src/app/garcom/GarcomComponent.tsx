'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  LogOut,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Send,
  Hash,
  Search,
  ShoppingCart,
  X,
  RefreshCw,
  MoveHorizontal,
  User,
  Check,
  ChevronLeft,
  Printer,
  CreditCard,
  Zap,
  UtensilsCrossed,
} from 'lucide-react'
import { signOut } from 'next-auth/react'
import { getAvailableComplements, getAvailableFlavors, isProductSoldOut } from '@/lib/product-availability'
import toast from 'react-hot-toast'
import { formatCurrency } from '@/lib/utils'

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

interface Comanda {
  id: string
  number: number
  status: string
  active: boolean
  responsibleName: string | null
}

interface ComandaItem {
  id: string
  quantity: number
  unitPrice: number
  totalPrice: number | null
  observations: string | null
  flavors: string | null
  product: { name: string }
  extras: { id: string; quantity: number; price: number; extra: { id: string; name: string } }[]
  complements: { id: string; complement: { id: string; name: string } }[]
}

interface ComandaOrder {
  id: string
  orderNumber: number
  status: string
  total: number
  items: ComandaItem[]
}

interface ComandaDetails {
  id: string
  number: number
  status: string
  active: boolean
  responsibleName: string | null
  orders: ComandaOrder[]
}

interface CartItem {
  product: Product
  quantity: number
  observations: string
  extras: { extraId: string; name: string; price: number; quantity: number }[]
  flavors: string[]
  complements: string[]
}

export default function GarcomComponent({ isAdminView = false }: { isAdminView?: boolean }) {
  const router = useRouter()
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [comandas, setComandas] = useState<Comanda[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [selectedComanda, setSelectedComanda] = useState<string | null>(null)
  const [comandaDetails, setComandaDetails] = useState<ComandaDetails | null>(null)
  const [cart, setCart] = useState<CartItem[]>([])
  const [step, setStep] = useState<'comanda' | 'details' | 'menu' | 'cart'>('comanda')
  const [loading, setLoading] = useState(false)
  const [loadingDetails, setLoadingDetails] = useState(false)

  // Batch fields (Admin Only)
  const [startNumber, setStartNumber] = useState(1)
  const [quantity, setQuantity] = useState(10)

  // Search filter
  const [search, setSearch] = useState('')

  // Table responsible details
  const [responsibleName, setResponsibleName] = useState('')

  // Migrating item state
  const [migratingItem, setMigratingItem] = useState<{ id: string; name: string } | null>(null)

  // Modal for adding product variable details
  const [modalProduct, setModalProduct] = useState<Product | null>(null)
  const [showCloseModal, setShowCloseModal] = useState(false)
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState('dinheiro')
  const [checkoutChangeFor, setCheckoutChangeFor] = useState('')

  const [modalExtras, setModalExtras] = useState<{ extraId: string; name: string; price: number; quantity: number }[]>([])
  const [modalObs, setModalObs] = useState('')
  const [modalFlavors, setModalFlavors] = useState<string[]>([])
  const [modalComplements, setModalComplements] = useState<string[]>([])

  useEffect(() => {
    fetchData()
  }, [])

  // Polling for real-time updates every 5 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      fetchDataSilent()
      if (selectedComanda) {
        fetchComandaDetailsSilent(selectedComanda)
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [selectedComanda, comandaDetails])

  const createBatch = async () => {
    const res = await fetch('/api/admin/comandas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ startNumber, quantity }),
    })
    if (res.ok) {
      toast.success('Comandas criadas')
      fetchData()
    } else {
      const d = await res.json()
      toast.error(d.error || 'Erro')
    }
  }

  const toggleActive = async (id: string, active: boolean) => {
    await fetch(`/api/admin/comandas/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !active }),
    })
    fetchData()
    if (selectedComanda === id) {
      fetchComandaDetailsSilent(id)
    }
  }

  const release = async (id: string) => {
    await fetch(`/api/admin/comandas/${id}/release`, { method: 'POST' })
    toast.success('Comanda liberada')
    fetchData()
    if (selectedComanda === id) {
      fetchComandaDetailsSilent(id)
    }
  }

  const openCloseModal = () => {
    setCheckoutPaymentMethod('dinheiro')
    setCheckoutChangeFor('')
    setShowCloseModal(true)
  }

  const printComandaBill = async () => {
    if (!comandaDetails) return
    try {
      const res = await fetch(`/api/admin/comandas/${comandaDetails.id}/print-bill`, { method: 'POST' })
      if (res.ok) {
        toast.success('Pré-conta enviada para impressão!')
      } else {
        toast.error('Erro ao enviar pré-conta')
      }
    } catch {
      toast.error('Erro de conexão com o servidor')
    }
  }

  const confirmCloseComanda = async () => {
    if (!comandaDetails) return
    const changeVal = parseFloat(checkoutChangeFor || '0')
    if (checkoutPaymentMethod === 'dinheiro' && checkoutChangeFor && changeVal < totalComandaValue) {
      toast.error('O valor para troco deve ser maior que o total da mesa')
      return
    }

    try {
      const res = await fetch(`/api/admin/comandas/${comandaDetails.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod: checkoutPaymentMethod,
          changeFor: checkoutPaymentMethod === 'dinheiro' && changeVal > totalComandaValue ? changeVal : null,
        }),
      })

      if (res.ok) {
        toast.success(`Comanda #${comandaDetails.number} fechada com sucesso!`)
        setShowCloseModal(false)
        fetchData()
        setSelectedComanda(null)
        setComandaDetails(null)
        setStep('comanda')
      } else {
        toast.error('Erro ao fechar comanda')
      }
    } catch {
      toast.error('Erro de conexão ao fechar comanda')
    }
  }


  const deleteComanda = async (id: string) => {
    if (!confirm('Excluir comanda?')) return
    const res = await fetch(`/api/admin/comandas/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Excluída')
      fetchData()
      if (selectedComanda === id) {
        setSelectedComanda(null)
        setStep('comanda')
      }
    } else {
      toast.error('Comanda com pedidos abertos não pode ser excluída')
    }
  }

  const fetchData = async () => {
    try {
      const [catRes, prodRes, cmdRes] = await Promise.all([
        fetch('/api/admin/categories'),
        fetch('/api/admin/products?active=true'),
        fetch('/api/admin/comandas'),
      ])

      if (catRes.ok) setCategories(await catRes.json())
      if (prodRes.ok) setProducts(await prodRes.json())
      if (cmdRes.ok) {
        const data = await cmdRes.json()
        if (isAdminView) {
          setComandas(data)
        } else {
          setComandas(data.filter((c: Comanda) => c.active !== false && c.status !== 'inativa'))
        }
      }
    } catch {
      toast.error('Erro ao buscar dados básicos')
    }
  }

  const fetchDataSilent = async () => {
    try {
      const [cmdRes] = await Promise.all([
        fetch('/api/admin/comandas'),
      ])
      if (cmdRes.ok) {
        const data = await cmdRes.json()
        if (isAdminView) {
          setComandas(data)
        } else {
          setComandas(data.filter((c: Comanda) => c.active !== false && c.status !== 'inativa'))
        }
      }
    } catch {}
  }

  const fetchComandaDetailsSilent = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/comandas/${id}`)
      if (res.ok) {
        const data = await res.json()
        setComandaDetails(data)
        const isEditing = document.activeElement === document.querySelector('input[placeholder*="Ex: Mesa do"]')
        if (!isEditing) {
          setResponsibleName(data.responsibleName || '')
        }
      }
    } catch {}
  }

  const fetchComandaDetails = async (id: string) => {
    setLoadingDetails(true)
    try {
      const res = await fetch(`/api/admin/comandas/${id}`)
      if (res.ok) {
        const data = await res.json()
        setComandaDetails(data)
        setResponsibleName(data.responsibleName || '')
      } else {
        toast.error('Não foi possível obter detalhes de comanda')
      }
    } catch {
      toast.error('Erro de conexão ao obter detalhes')
    } finally {
      setLoadingDetails(false)
    }
  }

  const handleSaveResponsible = async () => {
    if (!selectedComanda) return
    try {
      const res = await fetch(`/api/admin/comandas/${selectedComanda}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ responsibleName }),
      })
      if (res.ok) {
        toast.success('Responsável atualizado com sucesso!', { id: 'resp-save', duration: 1500 })
        // Refresh comanda details and items
        fetchComandaDetails(selectedComanda)
        fetchData()
      } else {
        toast.error('Falha ao atualizar responsável')
      }
    } catch {
      toast.error('Conexão falhou ao salvar responsável')
    }
  }

  const handleDeleteItem = async (itemId: string) => {
    if (!confirm('Deseja realmente remover este item da comanda?')) return
    setLoading(true)
    try {
      const res = await fetch('/api/admin/comandas/delete-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderItemId: itemId }),
      })

      if (res.ok) {
        toast.success('Item excluído da comanda!')
        if (selectedComanda) {
          await fetchComandaDetails(selectedComanda)
        }
        fetchData()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Erro ao excluir item')
      }
    } catch {
      toast.error('Falha de conexão ao excluir item')
    } finally {
      setLoading(false)
    }
  }

  const handleMigrateItem = async (targetId: string) => {
    if (!migratingItem) return
    setLoading(true)
    try {
      const res = await fetch('/api/admin/comandas/migrate-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderItemId: migratingItem.id,
          targetComandaId: targetId,
        }),
      })

      if (res.ok) {
        toast.success(`Item migrado com sucesso!`)
        setMigratingItem(null)
        if (selectedComanda) {
          await fetchComandaDetails(selectedComanda)
        }
        fetchData()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Erro ao migrar item')
      }
    } catch {
      toast.error('Falha de conexão ao migrar item')
    } finally {
      setLoading(false)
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
      // Find if we already have the EXACT same item configuration in cart
      const existingIdx = prev.findIndex(
        (c) =>
          c.product.id === product.id &&
          c.observations === obs &&
          JSON.stringify(c.flavors) === JSON.stringify(flavors) &&
          JSON.stringify(c.complements) === JSON.stringify(complements) &&
          JSON.stringify(c.extras) === JSON.stringify(extras)
      )

      if (existingIdx > -1) {
        const updated = [...prev]
        updated[existingIdx].quantity += 1
        return updated
      }

      return [...prev, { product, quantity: 1, observations: obs, extras, flavors, complements }]
    })
    toast.success(`${product.name} adicionado`, { duration: 1500, id: `add-${product.id}` })
  }

  const handleModalAdd = () => {
    if (!modalProduct) return
    const isVariable = modalProduct.type === 'variavel' && modalAvailableFlavors.length > 0
    if (isVariable && modalFlavors.length === 0) {
      toast.error('Selecione pelo menos 1 sabor')
      return
    }
    const selectedExtras = modalExtras.filter((e) => e.quantity > 0)
    addDirectToCart(modalProduct, selectedExtras, modalObs, modalFlavors, modalComplements)
    setModalProduct(null)
  }

  const updateQuantity = (index: number, delta: number) => {
    setCart((prev) => {
      const updated = [...prev]
      updated[index].quantity += delta
      if (updated[index].quantity <= 0) updated.splice(index, 1)
      return updated
    })
  }

  const getItemBasePrice = (item: CartItem) => {
    let base = Number(item.product.price || 0)
    if (item.product.type === 'variavel' && item.flavors?.length && Array.isArray(item.product.flavors)) {
      const flavorPrices = item.product.flavors
        .filter((fl) => item.flavors.includes(fl.name) && fl.price != null)
        .map((fl) => Number(fl.price))
      if (flavorPrices.length > 0) {
        base = Math.max(...flavorPrices)
      }
    }
    return base
  }

  // Cart elements totals computation
  const cartSubtotal = cart.reduce((sum, item) => {
    const itemExtrasPrice = item.extras.reduce((total, ext) => total + ext.price * ext.quantity, 0)
    return sum + (getItemBasePrice(item) + itemExtrasPrice) * item.quantity
  }, 0)

  const handleSendOrder = async () => {
    if (!selectedComanda) {
      toast.error('Selecione uma comanda')
      return
    }
    if (cart.length === 0) {
      toast.error('Carrinho vazio')
      return
    }

    setLoading(true)
    try {
      const comanda = comandas.find((c) => c.id === selectedComanda)
      const res = await fetch('/api/admin/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: `Comanda #${comanda?.number}`,
          type: 'local',
          paymentMethod: 'dinheiro',
          comandaId: selectedComanda,
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            observations: item.observations,
            flavors: item.flavors,
            complements: item.complements,
            extras: item.extras.map((ext) => ({ extraId: ext.extraId, quantity: ext.quantity })),
          })),
        }),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success(`Pedido #${data.orderNumber} enviado para a cozinha!`)

        // Ensure comanda marked occupied
        await fetch(`/api/admin/comandas/${selectedComanda}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'ocupada' }),
        })

        setCart([])
        setStep('details')
        await fetchComandaDetails(selectedComanda)
        fetchData()
      } else {
        toast.error('Erro ao enviar pedido')
      }
    } catch {
      toast.error('Erro de conexão')
    } finally {
      setLoading(false)
    }
  }

  // Filtered lists
  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase())
    const matchesCategory = selectedCategory ? p.categoryId === selectedCategory : true
    return matchesSearch && matchesCategory
  })

  // Calculate comanda details elements totals
  const totalComandaValue = comandaDetails?.orders.reduce((sum, order) => sum + order.total, 0) || 0

  const modalAvailableFlavors = modalProduct ? getAvailableFlavors(modalProduct.flavors) : []
  const modalAvailableComplements = modalProduct ? getAvailableComplements(modalProduct.complements) : []

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex flex-col text-gray-900 dark:text-gray-100 font-sans">
      {/* Header */}
      {!isAdminView && (
        <header className="bg-primary-600 dark:bg-primary-700 text-white px-4 py-3.5 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <ShoppingBag className="w-6 h-6" />
            <h1 className="text-lg font-bold">Garçom AllDelivery</h1>
          </div>
          <div className="flex items-center gap-3">
            {cart.length > 0 && step !== 'comanda' && (
              <button
                onClick={() => setStep('cart')}
                className="relative bg-white/20 dark:bg-white/10 rounded-full p-2 hover:bg-white/30 transition animate-pulse"
              >
                <ShoppingCart className="w-5 h-5 text-white" />
                <span className="absolute -top-1 -right-1 bg-red-550 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
                  {cart.reduce((s, c) => s + c.quantity, 0)}
                </span>
              </button>
            )}
            <button onClick={() => signOut()} className="text-white/80 hover:text-white transition p-1.5" title="Sair do App">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>
      )}

      {/* Switch Navegação Garçom */}
      {!isAdminView && (
        <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-4 py-2">
          <div className="max-w-md mx-auto flex items-center gap-2">
            <button
              type="button"
              className="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 bg-primary-600 text-white shadow-sm"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" /> Mesas & Comandas
            </button>
            <button
              type="button"
              onClick={() => router.push('/garcom/pedido-rapido')}
              className="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            >
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" /> Pedido Rápido & Delivery
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className={`flex-1 p-4 max-w-4xl mx-auto w-full ${isAdminView ? '' : 'pb-24'}`}>
        
        {/* STEP 1: COMANDA SELECTION GRID */}
        {step === 'comanda' && (
          <div>
            {/* Batch creation (Admin Only) */}
            {isAdminView && (
              <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl p-5 shadow-sm mb-6">
                <h2 className="font-extrabold text-sm uppercase text-gray-500 dark:text-gray-400 tracking-wider mb-4">Gerar Comandas em Lote</h2>
                <div className="flex flex-wrap gap-4 items-end">
                  <div className="flex-1 min-w-[120px]">
                    <label className="text-xs font-bold text-gray-400 dark:text-gray-550 uppercase block mb-1">Número inicial</label>
                    <input
                      type="number"
                      value={startNumber}
                      onChange={(e) => setStartNumber(Number(e.target.value))}
                      className="w-full text-sm font-bold bg-gray-55 dark:bg-gray-800 border border-gray-150 dark:border-gray-705 rounded-xl px-3 py-2.5 outline-none focus:ring-1 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
                    />
                  </div>
                  <div className="flex-1 min-w-[120px]">
                    <label className="text-xs font-bold text-gray-400 dark:text-gray-550 uppercase block mb-1">Quantidade</label>
                    <input
                      type="number"
                      value={quantity}
                      onChange={(e) => setQuantity(Number(e.target.value))}
                      className="w-full text-sm font-bold bg-gray-55 dark:bg-gray-800 border border-gray-150 dark:border-gray-705 rounded-xl px-3 py-2.5 outline-none focus:ring-1 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
                    />
                  </div>
                  <button onClick={createBatch} className="bg-primary-600 hover:bg-primary-700 text-white font-extrabold text-sm py-2.5 px-6 rounded-xl flex items-center gap-2 h-[42px] transition active:scale-95 leading-none">
                    <Plus className="w-4 h-4" /> Gerar Lote
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-between items-center mb-5">
              <h2 className="text-xl font-extrabold text-gray-800 dark:text-white">Comandas / Mesas</h2>
              <button onClick={fetchData} className="text-gray-500 hover:text-primary-600 dark:hover:text-primary-400 p-1">
                <RefreshCw className="w-5 h-5 animate-spin" style={{ animationDuration: '3s' }} />
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-4">
              {comandas.map((comanda) => {
                const isInactive = !comanda.active || comanda.status === 'inativa'
                return (
                  <button
                    key={comanda.id}
                    onClick={() => {
                      setSelectedComanda(comanda.id)
                      fetchComandaDetails(comanda.id)
                      setStep('details')
                      setCart([]) // Prevent persistent global cart leakage! Purely bind draft inside active selected comanda.
                    }}
                    className={`aspect-square rounded-2xl flex flex-col items-center justify-center text-white font-bold transition-all hover:scale-105 shadow-md p-3 relative ${
                      isInactive
                        ? 'bg-gray-400 dark:bg-gray-800/80 ring-2 ring-gray-200 dark:ring-gray-700 text-gray-200 dark:text-gray-500'
                        : comanda.status === 'ocupada'
                        ? 'bg-orange-500 hover:bg-orange-600 ring-2 ring-orange-200 dark:ring-orange-900/30'
                        : 'bg-green-500 hover:bg-green-600 ring-2 ring-green-200 dark:ring-green-900/30'
                    }`}
                  >
                    <Hash className="w-6 h-6 mb-1 opacity-70" />
                    <span className="text-2xl font-black">{comanda.number}</span>
                    {comanda.responsibleName ? (
                      <span className="absolute bottom-2 left-1.5 right-1.5 text-[10px] font-medium truncate opacity-95 leading-tight block text-center bg-black/10 rounded px-1">
                        {comanda.responsibleName}
                      </span>
                    ) : isInactive ? (
                      <span className="absolute bottom-2 text-[9px] uppercase tracking-wider font-extrabold opacity-60">Inativa</span>
                    ) : null}
                  </button>
                )
              })}
            </div>
            {comandas.length === 0 && (
              <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                <p className="text-lg">Nenhuma comanda disponível no momento.</p>
                <p className="text-xs mt-1">Gere novas comandas no painel acima ou reinicie sua busca.</p>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: COMANDA DETAILS (Active orders, totals, item migration, naming table holder) */}
        {step === 'details' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => { setStep('comanda'); setSelectedComanda(null); setComandaDetails(null); setCart([]) }}
                className="text-primary-600 dark:text-primary-400 text-sm hover:underline flex items-center font-bold"
              >
                <ChevronLeft className="w-5 h-5 mr-1" /> Comandas
              </button>
              {comandaDetails && (
                <span className={`px-3.5 py-1 rounded-full text-xs font-extrabold uppercase shadow-sm ${
                  comandaDetails.status === 'ocupada' ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                }`}>
                  Comanda #{comandaDetails.number} — {comandaDetails.status === 'ocupada' ? 'Ocupada' : 'Livre'}
                </span>
              )}
            </div>

            {loadingDetails ? (
              <div className="flex flex-col items-center justify-center py-20">
                <RefreshCw className="w-8 h-8 text-primary-600 dark:text-primary-400 animate-spin mb-2" />
                <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Buscando consumo da mesa...</p>
              </div>
            ) : comandaDetails ? (
              <div className="space-y-5">
                
                {/* Table Naming Section */}
                <div className="bg-white dark:bg-gray-900 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-800 flex items-center gap-3">
                  <div className="p-2 bg-primary-50 dark:bg-primary-950/40 rounded-xl text-primary-600 dark:text-primary-400">
                    <User className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase">Responsável pela Mesa / Identificação</label>
                    <input
                      type="text"
                      value={responsibleName}
                      onChange={(e) => setResponsibleName(e.target.value)}
                      onBlur={handleSaveResponsible}
                      placeholder="Ex: Mesa do João, João Silva (opcional)..."
                      className="text-sm font-bold text-gray-800 dark:text-gray-100 placeholder-gray-300 dark:placeholder-gray-600 w-full focus:outline-none border-b border-transparent focus:border-primary-500 pb-0.5 mt-0.5 bg-transparent"
                    />
                  </div>
                </div>

                {/* Bill Sum Summary */}
                <div className="bg-gradient-to-r from-primary-600 to-indigo-650 dark:from-primary-700 dark:to-indigo-755 text-white rounded-3xl p-5 shadow-lg flex justify-between items-center">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-primary-200">Consumo Acumulado</p>
                    <p className="text-3xl font-black mt-1">{formatCurrency(totalComandaValue)}</p>
                  </div>
                  <Hash className="w-12 h-12 opacity-20" />
                </div>

                {/* Ordered Items lists */}
                <div className="space-y-3">
                  <h3 className="font-extrabold text-sm uppercase text-gray-500 dark:text-gray-400 tracking-wider">Produtos já lançados</h3>
                  
                  {comandaDetails.orders.flatMap(o => o.items).length === 0 ? (
                    <div className="bg-white dark:bg-gray-900 rounded-2xl p-8 text-center border border-dashed border-gray-200 dark:border-gray-800">
                      <p className="text-gray-400 dark:text-gray-500 text-sm">Nenhum produto pedido para esta comanda ainda.</p>
                    </div>
                  ) : (
                    comandaDetails.orders.map((order) => (
                      <div key={order.id} className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 p-4 space-y-3">
                        <div className="flex justify-between items-center text-xs font-bold text-gray-400 dark:text-gray-500 border-b border-gray-50 dark:border-gray-800 pb-2">
                          <span>LANÇADO NO PEDIDO #{order.orderNumber}</span>
                          <span className="text-primary-600 dark:text-primary-400 px-2 py-0.5 bg-primary-50 dark:bg-primary-950/40 rounded capitalize">{order.status}</span>
                        </div>
                        <div className="divide-y divide-gray-50 dark:divide-gray-800">
                          {order.items.map((item) => {
                            const itemExtrasPrice = item.extras.reduce((total, ext) => total + ext.price * (ext.quantity || 1), 0)
                            const price = (item.unitPrice + itemExtrasPrice) * item.quantity

                            return (
                              <div key={item.id} className="py-3.5 flex justify-between items-start gap-4">
                                <div className="flex-1 space-y-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-extrabold text-primary-600 dark:text-primary-400 text-sm">{item.quantity}x</span>
                                    <span className="font-bold text-gray-800 dark:text-gray-200 text-sm">{item.product.name}</span>
                                  </div>
                                  
                                  {/* Flavors display */}
                                  {item.flavors && (() => {
                                    try {
                                      const fl = JSON.parse(item.flavors)
                                      return fl.length > 0 ? (
                                        <p className="text-xs text-purple-600 dark:text-purple-400 font-medium pl-4">Sabores: {fl.join(', ')}</p>
                                      ) : null
                                    } catch {
                                      return null
                                    }
                                  })()}

                                  {/* Extras display */}
                                  {item.extras.map((extra) => (
                                    <p key={extra.id} className="text-xs text-gray-500 dark:text-gray-400 pl-4">+ {extra.quantity}x {extra.extra.name}</p>
                                  ))}

                                  {/* Complements display */}
                                  {item.complements.map((c) => (
                                    <p key={c.id} className="text-xs text-teal-600 dark:text-teal-400 font-medium pl-4">🧩 {c.complement.name}</p>
                                  ))}

                                  {item.observations && (
                                    <p className="text-xs font-medium text-gray-400 dark:text-gray-500 pl-4 italic">Obs: {item.observations}</p>
                                  )}
                                </div>

                                <div className="flex flex-col items-end gap-2.5">
                                  <span className="font-extrabold text-sm text-gray-800 dark:text-gray-100">{formatCurrency(price)}</span>
                                  <div className="flex gap-1">
                                    <button
                                      onClick={() => setMigratingItem({ id: item.id, name: item.product.name })}
                                      className="p-1 text-gray-400 hover:text-primary-600 bg-gray-50 hover:bg-primary-50 rounded transition"
                                      title="Realocar item de comanda"
                                    >
                                      <MoveHorizontal className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteItem(item.id)}
                                      className="p-1 text-gray-400 hover:text-red-650 bg-gray-55 hover:bg-red-55 rounded transition"
                                      title="Excluir item lançados"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Admin-only controls rendered directly here */}
                {isAdminView && (
                  <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl p-5 shadow-sm space-y-4">
                    <h3 className="font-extrabold text-xs uppercase text-gray-500 dark:text-gray-400 tracking-wider">Controles da Mesa (Administrador)</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <button
                        onClick={openCloseModal}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3 px-4 rounded-xl text-xs transition active:scale-95 shadow-sm flex items-center justify-center gap-1.5"
                      >
                        <CreditCard className="w-4 h-4" /> Fechar Comanda
                      </button>
                      <button
                        onClick={printComandaBill}
                        className="bg-slate-800 hover:bg-slate-700 text-white font-extrabold py-3 px-4 rounded-xl text-xs transition active:scale-95 shadow-sm flex items-center justify-center gap-1.5 border border-slate-700"
                      >
                        <Printer className="w-4 h-4" /> Imprimir Conta
                      </button>
                      <button
                        onClick={() => release(comandaDetails.id)}
                        className="bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 font-extrabold py-3 px-4 rounded-xl text-xs transition active:scale-95 shadow-sm"
                      >
                        Liberar Mesa
                      </button>
                      <button
                        onClick={() => toggleActive(comandaDetails.id, comandaDetails.active)}
                        className="bg-gray-50 dark:bg-gray-850 hover:bg-gray-100 dark:hover:bg-gray-750 text-gray-600 dark:text-gray-400 font-bold py-3 px-4 rounded-xl text-xs transition active:scale-95 shadow-sm border dark:border-gray-800"
                      >
                        {comandaDetails.active ? 'Inativar Mesa' : 'Ativar Mesa'}
                      </button>
                      <button
                        onClick={() => deleteComanda(comandaDetails.id)}
                        className="bg-red-600 hover:bg-red-700 text-white font-extrabold py-3 px-4 rounded-xl text-xs transition active:scale-95 shadow-sm"
                      >
                        Excluir Comanda
                      </button>
                    </div>
                  </div>
                )}

                {/* Sticky layout offset */}
                <div className="pt-16"></div>

                {/* Step Actions Bottom layout bar */}
                <div className="fixed bottom-0 left-0 right-0 p-4 bg-white/95 dark:bg-gray-900/95 backdrop-blur border-t border-gray-100 dark:border-gray-800 flex gap-3 max-w-4xl mx-auto shadow-2xl z-20">
                  <button
                    onClick={() => {
                      setStep('menu')
                      setCart([]) // Purge persistent global cart strictly mapping draft inside active selected comanda
                    }}
                    className="flex-1 bg-primary-600 hover:bg-primary-700 text-white font-extrabold py-3.5 px-4 rounded-2xl flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-95 text-sm"
                  >
                    <Plus className="w-5 h-5 animate-pulse" /> Adicionar Produtos
                  </button>
                  <button
                    onClick={printComandaBill}
                    className="bg-slate-800 hover:bg-slate-700 text-white font-extrabold py-3.5 px-4 rounded-2xl flex items-center justify-center gap-1.5 shadow-md transition-transform active:scale-95 text-sm border border-slate-700"
                    title="Imprimir pré-conta para entregar ao cliente"
                  >
                    <Printer className="w-5 h-5 text-slate-300" /> Conta
                  </button>
                  <button
                    onClick={openCloseModal}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3.5 px-4 rounded-2xl flex items-center justify-center gap-1.5 shadow-lg transition-transform active:scale-95 text-sm"
                    title="Fechar comanda e realizar checkout"
                  >
                    <CreditCard className="w-5 h-5" /> Fechar
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* STEP 3: QUICK ORDER CATALOG SCREEN (Category tabs, live filters, details modal popup) */}
        {step === 'menu' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => setStep('details')}
                className="text-primary-600 dark:text-primary-400 text-sm hover:underline flex items-center font-bold"
              >
                <ChevronLeft className="w-5 h-5 mr-1" /> Voltar à Comanda #{comandas.find(c => c.id === selectedComanda)?.number}
              </button>
              {cart.length > 0 && (
                <button
                  onClick={() => setStep('cart')}
                  className="bg-primary-100 dark:bg-primary-950/40 hover:bg-primary-200 dark:hover:bg-primary-900/60 text-primary-700 dark:text-primary-300 text-xs px-3.5 py-1.5 rounded-full font-bold shadow-sm"
                >
                  Ver Carrinho ({cart.reduce((s, c) => s + c.quantity, 0)})
                </button>
              )}
            </div>

            {/* Catalog search header */}
            <div className="bg-white dark:bg-gray-900 rounded-2xl p-3 shadow-sm border border-gray-100 dark:border-gray-800 flex items-center gap-2 mb-4">
              <Search className="w-5 h-5 text-gray-400 dark:text-gray-500 ml-1.5" />
              <input
                type="text"
                placeholder="Pesquisar produto pelo nome..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 text-sm bg-transparent outline-none placeholder-gray-300 dark:placeholder-gray-600 font-bold text-gray-800 dark:text-gray-100"
              />
              {search && (
                <button onClick={() => setSearch('')} className="p-1 text-gray-300 hover:text-gray-500 rounded-full">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Category tabs filters */}
            <div className="flex gap-2 overflow-x-auto pb-3.5 mb-4 scrollbar-hidden">
              <button
                onClick={() => setSelectedCategory(null)}
                className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap shadow-sm transition ${
                  !selectedCategory ? 'bg-primary-600 text-white font-black' : 'bg-white dark:bg-gray-800 border dark:border-gray-700 text-gray-500 dark:text-gray-400'
                }`}
              >
                Todos
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap shadow-sm transition ${
                    selectedCategory === cat.id ? 'bg-primary-600 text-white font-black' : 'bg-white dark:bg-gray-800 border dark:border-gray-700 text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Catalog products grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  onClick={() => openProductModal(product)}
                  className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-3.5 text-left flex flex-col justify-between cursor-pointer shadow-sm hover:shadow-md transition relative"
                >
                  <div>
                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                        className="w-full h-24 object-cover rounded-xl mb-3"
                      />
                    ) : (
                      <div className="w-full h-24 rounded-xl mb-3 bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-primary-500/15 dark:from-amber-500/20 dark:via-orange-500/15 dark:to-primary-500/20 border border-amber-500/20 flex items-center justify-center">
                        <span className="text-3xl filter drop-shadow">
                          {(() => {
                            const cat = categories.find((c) => c.id === product.categoryId)?.name?.toLowerCase() || ''
                            const name = product.name.toLowerCase()
                            if (cat.includes('hamb') || name.includes('burg') || name.includes('cheddar') || name.includes('bacon')) return '🍔'
                            if (cat.includes('bebida') || cat.includes('suco') || cat.includes('refrig') || name.includes('suco') || name.includes('coca')) return '🥤'
                            if (cat.includes('doce') || cat.includes('sobrem') || name.includes('nutella') || name.includes('romeu')) return '🍰'
                            if (cat.includes('lanche') || name.includes('esfiha') || name.includes('pastel') || name.includes('misto')) return '🥪'
                            return '🍽️'
                          })()}
                        </span>
                      </div>
                    )}
                    <h4 className="font-extrabold text-sm text-gray-900 dark:text-white line-clamp-2 leading-tight">{product.name}</h4>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-primary-600 dark:text-primary-400 font-extrabold text-sm">
                      {formatCurrency(product.price)}
                    </span>
                    <span className="w-7 h-7 bg-primary-50 dark:bg-primary-950/40 rounded-full flex items-center justify-center text-primary-600 dark:text-primary-400 hover:bg-primary-100 dark:hover:bg-primary-900 transition shadow-inner">
                      <Plus className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {filteredProducts.length === 0 && (
              <p className="text-center text-gray-400 dark:text-gray-500 font-medium py-12">Nenhum produto cadastrado nesta categoria.</p>
            )}

            {/* Sticky footer float cart info */}
            {cart.length > 0 && (
              <div className="fixed bottom-4 left-4 right-4 max-w-4xl mx-auto shadow-2xl z-20">
                <button
                  onClick={() => setStep('cart')}
                  className="bg-orange-500 hover:bg-orange-600 text-white w-full py-4 px-6 rounded-2xl flex items-center justify-between font-black shadow-lg transition-transform active:scale-95 text-sm"
                >
                  <span className="flex items-center gap-2">
                    <ShoppingCart className="w-5 h-5 animate-bounce" />
                    <span>VER ITENS SELECIONADOS</span>
                  </span>
                  <div className="flex items-center gap-2 bg-white/20 px-3 py-1 rounded-xl">
                    <span className="text-white text-xs">{cart.reduce((s, c) => s + c.quantity, 0)} itens</span>
                    <span>•</span>
                    <span>{formatCurrency(cartSubtotal)}</span>
                  </div>
                </button>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: CART ORDER PREVIEW SUMMARY & SUBMIT */}
        {step === 'cart' && (
          <div>
            <button
              onClick={() => setStep('menu')}
              className="text-primary-600 dark:text-primary-400 text-sm hover:underline mb-4 flex items-center font-bold"
            >
              <ChevronLeft className="w-5 h-5 mr-1" /> Voltar ao Cardápio
            </button>

            <h2 className="text-xl font-extrabold text-gray-800 dark:text-white mb-5">Novo Pedido da Mesa</h2>

            {cart.length === 0 ? (
              <div className="bg-white dark:bg-gray-900 rounded-2xl p-12 text-center border border-gray-100 dark:border-gray-800">
                <p className="text-gray-400 dark:text-gray-500">Nenhum item adicionado ao carrinho.</p>
                <button onClick={() => setStep('menu')} className="btn-primary mt-4 py-2 px-6">Adicionar itens</button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-3">
                  {cart.map((item, index) => {
                    const itemExtrasPrice = item.extras.reduce((total, ext) => total + ext.price * ext.quantity, 0)
                    const itemTotal = (getItemBasePrice(item) + itemExtrasPrice) * item.quantity

                    return (
                      <div key={index} className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex items-center gap-4.5 border border-gray-100 dark:border-gray-800 shadow-sm relative">
                        <div className="flex-1 space-y-1.5">
                          <div>
                            <p className="font-extrabold text-gray-900 dark:text-gray-100 text-sm">{item.product.name}</p>
                            <p className="text-primary-600 dark:text-primary-400 font-extrabold text-sm mt-0.5">
                              {formatCurrency(itemTotal)}
                            </p>
                          </div>

                          {/* Flavors display */}
                          {item.flavors.length > 0 && (
                            <p className="text-xs text-purple-600 dark:text-purple-400 font-semibold bg-purple-50 dark:bg-purple-950/40 rounded-lg px-2.5 py-1 inline-block">
                              Sabores: {item.flavors.join(', ')}
                            </p>
                          )}

                          {/* Complements display */}
                          {item.complements.length > 0 && (
                            <p className="text-xs text-teal-600 dark:text-teal-400 font-semibold bg-teal-50 dark:bg-teal-950/40 rounded-lg px-2.5 py-1 inline-block ml-1">
                              🧩 {item.complements.join(', ')}
                            </p>
                          )}

                          {/* Extras display */}
                          {item.extras.map((extra) => (
                            <p key={extra.extraId} className="text-xs text-gray-500 dark:text-gray-400 pl-2 block">
                              + {extra.quantity}x {extra.name} ({formatCurrency(extra.price)})
                            </p>
                          ))}

                          <input
                            type="text"
                            value={item.observations}
                            onChange={(e) => {
                              const updated = [...cart]
                              updated[index].observations = e.target.value
                              setCart(updated)
                            }}
                            placeholder="Adicionar observação ao item do pedido..."
                            className="mt-1 text-xs border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 w-full bg-transparent text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-primary-500 font-medium placeholder-gray-300 dark:placeholder-gray-600"
                          />
                        </div>
                        
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => updateQuantity(index, -1)}
                            className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 hover:border-gray-300 dark:hover:border-gray-600 shadow-inner"
                          >
                            <Minus className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                          </button>
                          <span className="w-8 text-center font-black text-sm text-gray-800 dark:text-gray-200">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(index, 1)}
                            className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 hover:border-gray-300 dark:hover:border-gray-600 shadow-inner"
                          >
                            <Plus className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex items-center justify-between border border-gray-150 dark:border-gray-800 shadow-sm">
                  <span className="font-extrabold text-sm text-gray-500 dark:text-gray-400">VALOR DO SUBPEDIDO</span>
                  <span className="font-black text-xl text-primary-600 dark:text-primary-400">{formatCurrency(cartSubtotal)}</span>
                </div>

                <button
                  onClick={handleSendOrder}
                  disabled={loading}
                  className="btn-primary w-full py-4 text-sm font-black rounded-2xl mt-4 shadow-lg active:scale-95 transition-transform"
                >
                  <Send className="w-5 h-5 mr-2" />
                  {loading ? 'ENVIANDO PEDIDO...' : 'ENVIAR PARA A COZINHA'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL: ITEM MIGRATION SUBMODAL LIST */}
      {migratingItem && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-2xl max-w-md w-full p-6 animate-in zoom-in-95 duration-100 max-h-[80vh] flex flex-col justify-between border border-gray-100 dark:border-gray-800">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-black text-gray-950 dark:text-white">Realocar Produto</h3>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Selecione para qual comanda migrar o item <span className="font-extrabold text-gray-700 dark:text-gray-300">{migratingItem.name}</span></p>
                </div>
                <button
                  onClick={() => setMigratingItem(null)}
                  className="p-1 text-gray-300 hover:text-gray-500 rounded-full"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* List table selectors */}
              <div className="grid grid-cols-4 gap-2 overflow-y-auto max-h-[50vh] p-1">
                {comandas
                  .filter((c) => c.id !== selectedComanda)
                  .map((cmd) => (
                    <button
                      key={cmd.id}
                      onClick={() => handleMigrateItem(cmd.id)}
                      disabled={loading}
                      className={`py-3.5 rounded-xl font-extrabold text-sm flex flex-col items-center justify-center border transition shadow-sm ${
                        cmd.status === 'ocupada'
                          ? 'border-orange-200 bg-orange-50 text-orange-600 hover:bg-orange-100 hover:border-orange-300'
                          : 'border-green-200 bg-green-50 text-green-600 hover:bg-green-100 hover:border-green-300'
                      }`}
                    >
                      <span className="text-[9px] uppercase tracking-wider font-extrabold mb-0.5 opacity-60">Comanda</span>
                      <span className="text-lg font-black leading-none">{cmd.number}</span>
                    </button>
                  ))}
              </div>
              {comandas.filter((c) => c.id !== selectedComanda).length === 0 && (
                <p className="text-center text-gray-400 text-sm py-4">Nenhuma outra comanda ativa para migração.</p>
              )}
            </div>
            
            <button
              onClick={() => setMigratingItem(null)}
              className="btn-secondary w-full py-3.5 mt-5 rounded-2xl text-xs font-bold"
            >
              Cancelar Migração
            </button>
          </div>
        </div>
      )}

      {/* MODAL: PRODUCT CUSTOMIZATION POPUP (Flavors, extras, complements selection) */}
      {modalProduct && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl shadow-2xl max-w-lg w-full max-h-[85vh] sm:max-h-[80vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-3">
                {modalProduct.image ? (
                  <img
                    src={modalProduct.image}
                    alt={modalProduct.name}
                    className="w-12 h-12 rounded-xl object-cover"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/20 flex items-center justify-center text-2xl">
                    {(() => {
                      const cat = categories.find((c) => c.id === modalProduct.categoryId)?.name?.toLowerCase() || ''
                      const name = modalProduct.name.toLowerCase()
                      if (cat.includes('hamb') || name.includes('burg') || name.includes('cheddar') || name.includes('bacon')) return '🍔'
                      if (cat.includes('bebida') || cat.includes('suco') || cat.includes('refrig') || name.includes('suco') || name.includes('coca')) return '🥤'
                      if (cat.includes('doce') || cat.includes('sobrem') || name.includes('nutella') || name.includes('romeu')) return '🍰'
                      if (cat.includes('lanche') || name.includes('esfiha') || name.includes('pastel') || name.includes('misto')) return '🥪'
                      return '🍽️'
                    })()}
                  </div>
                )}
                <div>
                  <h3 className="font-extrabold text-gray-950 dark:text-white leading-tight text-base">{modalProduct.name}</h3>
                  <p className="text-xs text-primary-600 font-extrabold mt-1">{formatCurrency(modalProduct.price)}</p>
                </div>
              </div>
              <button
                onClick={() => setModalProduct(null)}
                className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition"
              >
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              
              {/* Variable Flavors */}
              {modalProduct.type === 'variavel' && modalProduct.flavors.length > 0 && (
                <div>
                  <p className="text-xs font-black text-purple-600 uppercase tracking-widest mb-2.5">
                    Selecione os sabores (até {modalProduct.maxFlavors}) — {modalFlavors.length}/{modalProduct.maxFlavors}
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
                                toast.error(`Você atingiu o limite de ${modalProduct.maxFlavors} sabor(es)`)
                                return prev
                              }
                              return [...prev, flavor.name]
                            })
                          }}
                          disabled={!isAvailable}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                            !isAvailable
                              ? 'border-gray-100 bg-gray-50 text-gray-300 dark:border-gray-800 dark:bg-gray-800 cursor-not-allowed'
                              : isSelected
                              ? 'border-purple-400 bg-purple-50 dark:bg-purple-950/45 text-purple-700 dark:text-purple-300'
                              : 'border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}
                        >
                          {flavor.name}
                          {flavor.price != null && <span className="ml-1 text-[10px] opacity-70">({formatCurrency(flavor.price)})</span>}
                          {!isAvailable && <span className="ml-1 text-[9px] opacity-60">esgotado</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Complements */}
              {modalAvailableComplements.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <p className="text-xs font-black text-teal-600 uppercase tracking-widest">Complementos</p>
                    <button
                      type="button"
                      onClick={() => {
                        const allNames = modalAvailableComplements.map((c) => c.complement.name)
                        setModalComplements((prev) => prev.length === allNames.length ? [] : allNames)
                      }}
                      className="text-[10px] text-teal-600 font-extrabold tracking-wider uppercase hover:underline"
                    >
                      {modalComplements.length === modalAvailableComplements.length ? 'Desmarcar' : 'Selecionar Todos'}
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
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                            isSelected
                              ? 'border-teal-400 bg-teal-50 dark:bg-teal-950/45 text-teal-700 dark:text-teal-300'
                              : 'border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}
                        >
                          {pc.complement.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Extras list selectors */}
              {modalProduct.extras.length > 0 && (
                <div>
                  <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2.5">Adicionais</p>
                  <div className="space-y-2">
                    {modalExtras.map((extra, idx) => (
                      <div key={extra.extraId} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-800 shadow-inner">
                        <div>
                          <p className="text-xs font-extrabold text-gray-850 dark:text-gray-100">{extra.name}</p>
                          <p className="text-[10px] text-green-600 font-bold mt-0.5">+ {formatCurrency(extra.price)}</p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            onClick={() => setModalExtras((prev) => prev.map((e, i) => i === idx ? { ...e, quantity: Math.max(0, e.quantity - 1) } : e))}
                            className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center bg-white dark:bg-gray-700 hover:bg-gray-100"
                          >
                            <Minus className="w-3.5 h-3.5 text-gray-500" />
                          </button>
                          <span className="w-5 text-center text-xs font-black">{extra.quantity}</span>
                          <button
                            onClick={() => setModalExtras((prev) => prev.map((e, i) => i === idx ? { ...e, quantity: e.quantity + 1 } : e))}
                            className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center bg-white dark:bg-gray-700 hover:bg-gray-100"
                          >
                            <Plus className="w-3.5 h-3.5 text-gray-500" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Observations */}
              <div>
                <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2">Observações</p>
                <textarea
                  value={modalObs}
                  onChange={(e) => setModalObs(e.target.value)}
                  placeholder="Ex: sem cebola, ponto médio, separar molho..."
                  rows={2}
                  className="w-full text-xs font-medium border border-gray-200 dark:border-gray-700 bg-transparent text-gray-805 dark:text-gray-100 rounded-xl px-3 py-2.5 outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>

              {/* Cost summary card */}
              {modalExtras.some((e) => e.quantity > 0) && (
                <div className="bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs">
                  <div className="flex justify-between text-gray-500 mb-1">
                    <span>Preço Base</span>
                    <span>{formatCurrency(modalProduct.price)}</span>
                  </div>
                  {modalExtras.filter((e) => e.quantity > 0).map((e) => (
                    <div key={e.extraId} className="flex justify-between text-gray-500 mb-0.5">
                      <span>{e.name} ({e.quantity}x)</span>
                      <span>+ {formatCurrency(e.price * e.quantity)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-black mt-2 pt-2 border-t border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white text-sm">
                    <span>Total do Item</span>
                    <span className="text-primary-600 dark:text-primary-400">
                      {formatCurrency(modalProduct.price + modalExtras.reduce((s, e) => s + e.price * e.quantity, 0))}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Addition to cart button */}
            <div className="p-4 border-t border-gray-100 dark:border-gray-800">
              <button
                onClick={handleModalAdd}
                className="bg-primary-600 hover:bg-primary-700 text-white w-full py-3.5 rounded-2xl flex items-center justify-center gap-2 font-black shadow-lg text-sm"
              >
                <ShoppingCart className="w-4 h-4" />
                Adicionar ao Carrinho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CHECKOUT / FECHAR COMANDA */}
      {showCloseModal && comandaDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 dark:border-gray-800 space-y-4 my-8">
            <div className="flex justify-between items-start pb-3 border-b border-gray-100 dark:border-gray-800">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                  💳 Fechar Comanda #{comandaDetails.number}
                </h3>
                {comandaDetails.responsibleName && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mt-0.5">
                    Mesa: {comandaDetails.responsibleName}
                  </p>
                )}
              </div>
              <button
                onClick={() => setShowCloseModal(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumo dos Itens Consumidos */}
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Itens Consumidos</label>
              {comandaDetails.orders.flatMap(o => o.items).map((it, idx) => {
                const itemExtrasPrice = (it.extras || []).reduce((s, e) => s + e.price * (e.quantity || 1), 0)
                const price = (it.unitPrice + itemExtrasPrice) * it.quantity
                return (
                  <div key={idx} className="flex justify-between text-xs py-1 border-b border-gray-50 dark:border-gray-800/60">
                    <span className="text-gray-700 dark:text-gray-300">
                      {it.quantity}x {it.product.name}
                    </span>
                    <span className="font-bold text-gray-900 dark:text-gray-100">
                      {formatCurrency(price)}
                    </span>
                  </div>
                )
              })}
            </div>

            {/* Total a Pagar */}
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-4 flex justify-between items-center">
              <span className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">TOTAL DA MESA:</span>
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                {formatCurrency(totalComandaValue)}
              </span>
            </div>

            {/* Forma de Pagamento */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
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
                    onClick={() => setCheckoutPaymentMethod(m.key)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition ${
                      checkoutPaymentMethod === m.key
                        ? 'bg-primary-600 text-white border-primary-600 shadow-md'
                        : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Troco em Dinheiro */}
            {checkoutPaymentMethod === 'dinheiro' && (
              <div className="space-y-2 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-3.5">
                <label className="text-xs font-extrabold text-amber-900 dark:text-amber-300 block">
                  Troco para quanto? (R$)
                </label>
                <input
                  type="number"
                  placeholder="Ex: 50.00"
                  step="any"
                  value={checkoutChangeFor}
                  onChange={(e) => setCheckoutChangeFor(e.target.value)}
                  className="w-full text-sm font-bold bg-white dark:bg-gray-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3 py-2 outline-none font-mono"
                />
                {(() => {
                  const changeVal = parseFloat(checkoutChangeFor || '0')
                  if (changeVal > totalComandaValue) {
                    return (
                      <div className="flex justify-between items-center text-xs font-extrabold text-amber-700 dark:text-amber-400 pt-1">
                        <span>Troco a devolver:</span>
                        <span className="text-base font-black text-amber-600 dark:text-amber-300 font-mono">
                          {formatCurrency(changeVal - totalComandaValue)}
                        </span>
                      </div>
                    )
                  }
                  return null
                })()}
              </div>
            )}

            {/* Ações */}
            <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex gap-3">
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="flex-1 py-3 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-bold rounded-xl text-xs hover:bg-gray-200 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmCloseComanda}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs shadow-lg transition active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" /> Confirmar e Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

