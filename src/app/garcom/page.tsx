'use client'

import { useState, useEffect } from 'react'
import { LogOut, ShoppingBag, Plus, Minus, Trash2, Send, Hash } from 'lucide-react'
import { signOut } from 'next-auth/react'
import toast from 'react-hot-toast'
import { formatCurrency } from '@/lib/utils'

interface Category {
  id: string
  name: string
}

interface Product {
  id: string
  name: string
  price: number
  image: string | null
  categoryId: string
  extras: { extra: { id: string; name: string; price: number } }[]
}

interface Comanda {
  id: string
  number: number
  status: string
}

interface CartItem {
  product: Product
  quantity: number
  observations: string
}

export default function GarcomPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [comandas, setComandas] = useState<Comanda[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [selectedComanda, setSelectedComanda] = useState<string | null>(null)
  const [cart, setCart] = useState<CartItem[]>([])
  const [step, setStep] = useState<'comanda' | 'menu' | 'cart'>('comanda')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    const [catRes, prodRes, cmdRes] = await Promise.all([
      fetch('/api/admin/categories'),
      fetch('/api/admin/products?active=true'),
      fetch('/api/admin/comandas'),
    ])

    if (catRes.ok) setCategories(await catRes.json())
    if (prodRes.ok) setProducts(await prodRes.json())
    if (cmdRes.ok) {
      const data = await cmdRes.json()
      setComandas(data.filter((c: Comanda) => c.status !== 'inativa'))
    }
  }

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id)
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        )
      }
      return [...prev, { product, quantity: 1, observations: '' }]
    })
    toast.success(`${product.name} adicionado`, { duration: 1500 })
  }

  const updateQuantity = (index: number, delta: number) => {
    setCart((prev) => {
      const updated = [...prev]
      updated[index].quantity += delta
      if (updated[index].quantity <= 0) updated.splice(index, 1)
      return updated
    })
  }

  const subtotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0)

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
          })),
        }),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success(`Pedido #${data.orderNumber} enviado à cozinha!`)

        // Mark comanda as occupied
        await fetch(`/api/admin/comandas/${selectedComanda}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'ocupada' }),
        })

        setCart([])
        setStep('comanda')
        setSelectedComanda(null)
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

  const filteredProducts = selectedCategory
    ? products.filter((p) => p.categoryId === selectedCategory)
    : products

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* Header */}
      <header className="bg-primary-600 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ShoppingBag className="w-6 h-6" />
          <h1 className="text-lg font-bold">Garçom</h1>
        </div>
        <div className="flex items-center gap-3">
          {cart.length > 0 && (
            <button
              onClick={() => setStep('cart')}
              className="relative bg-white/20 rounded-full p-2"
            >
              <ShoppingBag className="w-5 h-5" />
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center">
                {cart.length}
              </span>
            </button>
          )}
          <button onClick={() => signOut()} className="text-white/80 hover:text-white">
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 p-4">
        {step === 'comanda' && (
          <div>
            <h2 className="text-xl font-bold text-gray-900 mb-4">Selecione a Comanda</h2>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
              {comandas.map((comanda) => (
                <button
                  key={comanda.id}
                  onClick={() => {
                    setSelectedComanda(comanda.id)
                    setStep('menu')
                  }}
                  className={`aspect-square rounded-2xl flex flex-col items-center justify-center text-white font-bold text-xl transition-transform hover:scale-105 ${
                    comanda.status === 'ocupada'
                      ? 'bg-orange-500'
                      : 'bg-green-500'
                  }`}
                >
                  <Hash className="w-6 h-6 mb-1" />
                  {comanda.number}
                </button>
              ))}
            </div>
            {comandas.length === 0 && (
              <p className="text-center text-gray-500 mt-8">Nenhuma comanda disponível</p>
            )}
          </div>
        )}

        {step === 'menu' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => { setStep('comanda'); setSelectedComanda(null) }}
                className="text-primary-600 text-sm hover:underline"
              >
                ← Comandas
              </button>
              <span className="bg-primary-100 text-primary-700 px-3 py-1 rounded-full text-sm font-medium">
                Comanda #{comandas.find((c) => c.id === selectedComanda)?.number}
              </span>
            </div>

            {/* Category filter */}
            <div className="flex gap-2 overflow-x-auto pb-3 mb-4">
              <button
                onClick={() => setSelectedCategory(null)}
                className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap ${
                  !selectedCategory ? 'bg-primary-600 text-white' : 'bg-white text-gray-700'
                }`}
              >
                Todos
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap ${
                    selectedCategory === cat.id ? 'bg-primary-600 text-white' : 'bg-white text-gray-700'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Product grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredProducts.map((product) => (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  className="bg-white rounded-xl p-3 text-left hover:shadow-md transition-shadow"
                >
                  {product.image && (
                    <img
                      src={product.image}
                      alt={product.name}
                      className="w-full h-24 object-cover rounded-lg mb-2"
                    />
                  )}
                  <p className="font-medium text-sm text-gray-900 line-clamp-2">{product.name}</p>
                  <p className="text-primary-600 font-bold text-sm mt-1">
                    {formatCurrency(product.price)}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 'cart' && (
          <div>
            <button
              onClick={() => setStep(selectedComanda ? 'menu' : 'comanda')}
              className="text-primary-600 text-sm hover:underline mb-4"
            >
              ← Voltar
            </button>

            <h2 className="text-xl font-bold text-gray-900 mb-4">Carrinho</h2>

            {cart.length === 0 ? (
              <p className="text-center text-gray-500 mt-8">Carrinho vazio</p>
            ) : (
              <div className="space-y-3">
                {cart.map((item, index) => (
                  <div key={index} className="bg-white rounded-xl p-4 flex items-center gap-3">
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">{item.product.name}</p>
                      <p className="text-primary-600 font-bold">
                        {formatCurrency(item.product.price * item.quantity)}
                      </p>
                      <input
                        type="text"
                        value={item.observations}
                        onChange={(e) => {
                          const updated = [...cart]
                          updated[index].observations = e.target.value
                          setCart(updated)
                        }}
                        placeholder="Obs..."
                        className="mt-1 text-xs border rounded px-2 py-1 w-full"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => updateQuantity(index, -1)}
                        className="w-8 h-8 rounded-full border flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-8 text-center font-bold">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(index, 1)}
                        className="w-8 h-8 rounded-full border flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setCart(cart.filter((_, i) => i !== index))}
                        className="text-red-400 ml-2"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="bg-white rounded-xl p-4 flex items-center justify-between">
                  <span className="font-bold text-lg">Total</span>
                  <span className="font-bold text-lg text-primary-600">{formatCurrency(subtotal)}</span>
                </div>

                <button
                  onClick={handleSendOrder}
                  disabled={loading}
                  className="btn-primary w-full py-4 text-lg"
                >
                  <Send className="w-5 h-5 mr-2" />
                  {loading ? 'Enviando...' : 'Enviar para Cozinha'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
