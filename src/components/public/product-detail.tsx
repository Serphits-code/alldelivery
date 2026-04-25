'use client'

import { useState } from 'react'
import { ArrowLeft, Minus, Plus, ShoppingCart, Zap, Check, CheckSquare } from 'lucide-react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { useCartStore, type CartItemExtra, type CartItemFlavor } from '@/store/cart'
import { formatCurrency } from '@/lib/utils'
import { getAvailableComplements, getAvailableFlavors, isProductSoldOut } from '@/lib/product-availability'

interface Extra {
  extra: {
    id: string
    name: string
    price: number
  }
}

interface ProductFlavorData {
  id: string
  name: string
  price: number | null
  active: boolean
}

interface Product {
  id: string
  name: string
  slug: string
  description: string | null
  price: number
  image: string | null
  active: boolean
  hasExtras: boolean
  type: 'simples' | 'variavel'
  maxFlavors: number
  category: { name: string }
  ingredients: { ingredient: { id: string; name: string } }[]
  extras: Extra[]
  flavors: ProductFlavorData[]
  complements: { complement: { id: string; name: string; active: boolean } }[]
}

export function ProductDetail({ product }: { product: Product }) {
  const router = useRouter()
  const addItem = useCartStore((s) => s.addItem)
  const [quantity, setQuantity] = useState(1)
  const [observations, setObservations] = useState('')
  const [selectedExtras, setSelectedExtras] = useState<Record<string, number>>({})
  const [selectedFlavors, setSelectedFlavors] = useState<string[]>([])
  const [selectedComplements, setSelectedComplements] = useState<string[]>([])

  const availableFlavors = getAvailableFlavors(product.flavors)
  const availableComplements = getAvailableComplements(product.complements)
  const hasExtras = product.hasExtras && product.extras.length > 0
  const isVariable = product.type === 'variavel' && product.flavors.length > 0
  const hasComplements = availableComplements.length > 0
  const soldOut = isProductSoldOut(product)

  // Multi-step flow: info -> flavors (if variable) -> extras (if has extras) -> complements (if has complements)
  const [step, setStep] = useState<'info' | 'flavors' | 'extras' | 'complements'>('info')
  const [visible, setVisible] = useState(true)

  const goToStep = (next: 'info' | 'flavors' | 'extras' | 'complements') => {
    setVisible(false)
    setTimeout(() => {
      setStep(next)
      setVisible(true)
    }, 300)
  }

  const handleNextFromInfo = () => {
    if (soldOut) {
      toast.error('Produto esgotado no momento')
      return
    }
    if (isVariable) {
      goToStep('flavors')
    } else if (hasExtras) {
      goToStep('extras')
    } else if (hasComplements) {
      goToStep('complements')
    } else {
      handleAddToCart()
    }
  }

  const handleNextFromFlavors = () => {
    if (selectedFlavors.length === 0) {
      toast.error('Selecione pelo menos 1 sabor')
      return
    }
    if (hasExtras) {
      goToStep('extras')
    } else if (hasComplements) {
      goToStep('complements')
    } else {
      handleAddToCart()
    }
  }

  const handleToggleFlavor = (flavorId: string) => {
    const flavor = product.flavors.find((current) => current.id === flavorId)
    if (!flavor || flavor.active === false) {
      toast.error('Esse sabor está indisponível no momento')
      return
    }

    setSelectedFlavors((prev) => {
      if (prev.includes(flavorId)) {
        return prev.filter((id) => id !== flavorId)
      }
      if (prev.length >= product.maxFlavors) {
        toast.error(`Máximo de ${product.maxFlavors} sabor${product.maxFlavors > 1 ? 'es' : ''}`)
        return prev
      }
      return [...prev, flavorId]
    })
  }

  const handleExtraChange = (extraId: string, delta: number) => {
    setSelectedExtras((prev) => {
      const current = prev[extraId] || 0
      const next = Math.max(0, current + delta)
      if (next === 0) {
        const { [extraId]: _, ...rest } = prev
        return rest
      }
      return { ...prev, [extraId]: next }
    })
  }

  const extrasTotal = product.extras.reduce((sum, pe) => {
    const qty = selectedExtras[pe.extra.id] || 0
    return sum + pe.extra.price * qty
  }, 0)

  // For variable products, price is the highest priced selected flavor (or base price if no flavor has price)
  const flavorPriceAdjustment = isVariable && selectedFlavors.length > 0
    ? (() => {
        const flavorPrices = selectedFlavors
          .map((fId) => product.flavors.find((f) => f.id === fId)?.price)
          .filter((p): p is number => p != null)
        return flavorPrices.length > 0 ? Math.max(...flavorPrices) - product.price : 0
      })()
    : 0

  const unitTotal = product.price + flavorPriceAdjustment + extrasTotal
  const totalPrice = unitTotal * quantity

  const handleAddToCart = () => {
    if (soldOut) {
      toast.error('Produto esgotado no momento')
      return
    }
    if (isVariable && selectedFlavors.length === 0) {
      toast.error('Selecione pelo menos 1 sabor')
      return
    }
    const extras: CartItemExtra[] = Object.entries(selectedExtras).map(
      ([extraId, qty]) => {
        const pe = product.extras.find((e) => e.extra.id === extraId)!
        return { extraId, name: pe.extra.name, price: pe.extra.price, quantity: qty }
      }
    )
    const flavors: CartItemFlavor[] = selectedFlavors.map((fId) => {
      const f = product.flavors.find((fl) => fl.id === fId)!
      return { name: f.name, price: f.price }
    })
    addItem({
      productId: product.id,
      name: product.name,
      price: product.price + flavorPriceAdjustment,
      image: product.image,
      quantity,
      observations,
      extras,
      flavors,
      complements: selectedComplements.map((cId) => {
        const pc = availableComplements.find((c) => c.complement.id === cId)
        return pc?.complement.name || ''
      }).filter(Boolean),
    })
    toast.success('Adicionado ao carrinho!')
    router.push('/')
  }

  const panelClass = `transition-all duration-300 ease-in-out ${
    visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
  }`

  return (
    <div>
      {/* Back button */}
      <button
        onClick={() => router.back()}
        className="flex items-center gap-2 text-gray-600 hover:text-primary-600 mb-4 transition-colors"
      >
        <ArrowLeft className="w-5 h-5" />
        <span>Voltar</span>
      </button>

      <div className="md:grid md:grid-cols-2 gap-6 flex flex-col">
        {/* Card: Image */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden flex items-center justify-center aspect-square">
          {product.image ? (
            <img src={product.image} alt={product.name} className="w-full h-full object-contain" />
          ) : (
            <span className="text-8xl">🍔</span>
          )}
        </div>

        {/* Card: Details */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 overflow-hidden flex flex-col">

          {/* ── Step 1: Product info ── */}
          {step === 'info' && (
            <div className={`flex flex-col flex-1 ${panelClass}`}>
              <span className="text-sm text-primary-600 font-medium">{product.category.name}</span>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1">{product.name}</h1>

              {soldOut && (
                <div className="mt-3 inline-flex self-start rounded-full bg-red-100 dark:bg-red-900/30 px-3 py-1 text-sm font-medium text-red-600 dark:text-red-400">
                  Esgotado no momento
                </div>
              )}

              {product.description && (
                <p className="text-gray-600 dark:text-gray-400 mt-3">{product.description}</p>
              )}

              {product.ingredients.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Ingredientes</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {product.ingredients.map((pi) => (
                      <span key={pi.ingredient.id} className="px-2.5 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full text-xs">
                        {pi.ingredient.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-2xl font-bold text-primary-600 mt-4">{formatCurrency(product.price)}</p>

              <div className="mt-auto pt-6">
                <button onClick={handleNextFromInfo} disabled={soldOut} className="btn-primary w-full py-3 text-base disabled:opacity-50 disabled:cursor-not-allowed">
                  <ShoppingCart className="w-5 h-5 mr-2" />
                  {soldOut ? 'Produto esgotado' : isVariable ? 'Escolher Sabores' : 'Fazer Pedido'}
                </button>
              </div>
            </div>
          )}

          {/* ── Step 2: Flavors (variable products only) ── */}
          {step === 'flavors' && isVariable && (
            <div className={`flex flex-col flex-1 ${panelClass}`}>
              <div className="flex items-center gap-2 mb-4">
                <button onClick={() => goToStep('info')} className="text-gray-400 hover:text-primary-600 transition-colors">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Escolha os sabores</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    Selecione até {product.maxFlavors} sabor{product.maxFlavors > 1 ? 'es' : ''} ({selectedFlavors.length}/{product.maxFlavors})
                  </p>
                </div>
              </div>

              <div className="space-y-2 overflow-y-auto flex-1">
                {product.flavors.map((flavor) => {
                  const isSelected = selectedFlavors.includes(flavor.id)
                  const isAvailable = flavor.active !== false
                  return (
                    <button key={flavor.id} type="button"
                      onClick={() => handleToggleFlavor(flavor.id)}
                      disabled={!isAvailable}
                      className={`w-full flex items-center justify-between p-3 rounded-lg border text-left transition-colors ${
                        !isAvailable
                          ? 'border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800/60 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'border-purple-400 bg-purple-50 dark:bg-purple-900/20'
                          : 'border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`}>
                      <div className="flex items-center gap-3">
                        <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                          !isAvailable
                            ? 'border-gray-300 dark:border-gray-600 bg-gray-200 dark:bg-gray-700'
                            : isSelected ? 'border-purple-500 bg-purple-500' : 'border-gray-300 dark:border-gray-600'
                        }`}>
                          {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                        </div>
                        <span className={`text-sm font-medium ${!isAvailable ? 'text-gray-500 dark:text-gray-400' : isSelected ? 'text-purple-700 dark:text-purple-400' : 'text-gray-800 dark:text-gray-200'}`}>
                          {flavor.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {!isAvailable && <span className="text-xs text-red-500 dark:text-red-400">Indisponível</span>}
                        {flavor.price != null && (
                          <span className="text-sm text-purple-600 dark:text-purple-400">{formatCurrency(flavor.price)}</span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              <div className="mt-4 pt-4 border-t dark:border-gray-700">
                <button onClick={handleNextFromFlavors}
                  disabled={selectedFlavors.length === 0}
                  className="btn-primary w-full py-3 text-base disabled:opacity-50 disabled:cursor-not-allowed">
                  <ShoppingCart className="w-5 h-5 mr-2" />
                  {hasExtras ? 'Próximo: Adicionais' : hasComplements ? 'Próximo: Complementos' : `Adicionar ${formatCurrency(totalPrice)}`}
                </button>
              </div>
            </div>
          )}

          {/* ── Step 3: Extras ── */}
          {step === 'extras' && (
            <div className={`flex flex-col flex-1 ${panelClass}`}>
              <div className="flex items-center gap-2 mb-4">
                <button onClick={() => goToStep(isVariable ? 'flavors' : 'info')} className="text-gray-400 hover:text-primary-600 transition-colors">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-primary-600" />
                  <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Que tal turbinar?</h2>
                </div>
              </div>

              <div className="space-y-2 overflow-y-auto flex-1">
                {product.extras.map((pe) => (
                  <div key={pe.extra.id} className="flex items-center justify-between p-2.5 rounded-lg border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                    <div>
                      <span className="text-sm text-gray-800 dark:text-gray-200">{pe.extra.name}</span>
                      <span className="text-sm text-primary-600 ml-2">+{formatCurrency(pe.extra.price)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleExtraChange(pe.extra.id, -1)} disabled={!selectedExtras[pe.extra.id]}
                        className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40">
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-medium">{selectedExtras[pe.extra.id] || 0}</span>
                      <button onClick={() => handleExtraChange(pe.extra.id, 1)}
                        className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-700">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t dark:border-gray-700">
                {!hasComplements && (
                  <>
                    <label className="label">Observações</label>
                    <textarea value={observations} onChange={(e) => setObservations(e.target.value)}
                      placeholder="Ex: sem cebola, molho à parte..."
                      className="input resize-none h-16 mb-4" />
                  </>
                )}

                <div className="flex items-center gap-4">
                  {!hasComplements && (
                    <div className="flex items-center gap-3 bg-gray-100 dark:bg-gray-800 rounded-lg px-3 py-2">
                      <button onClick={() => setQuantity(Math.max(1, quantity - 1))}
                        className="w-8 h-8 rounded-full bg-white dark:bg-gray-700 shadow-sm flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-600 dark:text-white">
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-8 text-center font-semibold dark:text-white">{quantity}</span>
                      <button onClick={() => setQuantity(quantity + 1)}
                        className="w-8 h-8 rounded-full bg-white dark:bg-gray-700 shadow-sm flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-600 dark:text-white">
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  <button onClick={() => hasComplements ? goToStep('complements') : handleAddToCart()} className="btn-primary flex-1 py-3">
                    <ShoppingCart className="w-5 h-5 mr-2" />
                    {hasComplements ? 'Próximo: Complementos' : `Adicionar ${formatCurrency(totalPrice)}`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── Step 4: Complements ── */}
          {step === 'complements' && hasComplements && (
            <div className={`flex flex-col flex-1 ${panelClass}`}>
              <div className="flex items-center gap-2 mb-4">
                <button onClick={() => goToStep(hasExtras ? 'extras' : isVariable ? 'flavors' : 'info')} className="text-gray-400 hover:text-primary-600 transition-colors">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-teal-600" />
                  <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Complementos</h2>
                </div>
              </div>

              <div className="mb-3">
                <button
                  type="button"
                  onClick={() => {
                    const allIds = availableComplements.map((c) => c.complement.id)
                    setSelectedComplements((prev) =>
                      prev.length === allIds.length ? [] : allIds
                    )
                  }}
                  className="text-sm font-medium text-teal-600 hover:text-teal-700 transition-colors"
                >
                  {selectedComplements.length === availableComplements.length
                    ? '✕ Desmarcar todos'
                    : '✓ Incluir todos'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2 overflow-y-auto flex-1 content-start">
                {availableComplements.map((pc) => {
                  const isSelected = selectedComplements.includes(pc.complement.id)
                  return (
                    <button
                      key={pc.complement.id}
                      type="button"
                      onClick={() => {
                        setSelectedComplements((prev) =>
                          isSelected
                            ? prev.filter((id) => id !== pc.complement.id)
                            : [...prev, pc.complement.id]
                        )
                      }}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-colors ${
                        isSelected
                          ? 'border-teal-400 bg-teal-50 dark:bg-teal-900/20'
                          : 'border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`}
                    >
                      <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                        isSelected ? 'border-teal-500 bg-teal-500' : 'border-gray-300 dark:border-gray-600'
                      }`}>
                        {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                      </div>
                      <span className={`text-sm font-medium whitespace-nowrap ${isSelected ? 'text-teal-700 dark:text-teal-400' : 'text-gray-800 dark:text-gray-200'}`}>
                        {pc.complement.name}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-4 pt-4 border-t dark:border-gray-700">
                <label className="label">Observações</label>
                <textarea value={observations} onChange={(e) => setObservations(e.target.value)}
                  placeholder="Ex: sem cebola, molho à parte..."
                  className="input resize-none h-16 mb-4" />

                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-3 bg-gray-100 dark:bg-gray-800 rounded-lg px-3 py-2">
                    <button onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      className="w-8 h-8 rounded-full bg-white dark:bg-gray-700 shadow-sm flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-600 dark:text-white">
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-semibold dark:text-white">{quantity}</span>
                    <button onClick={() => setQuantity(quantity + 1)}
                      className="w-8 h-8 rounded-full bg-white dark:bg-gray-700 shadow-sm flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-600 dark:text-white">
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <button onClick={handleAddToCart} className="btn-primary flex-1 py-3">
                    <ShoppingCart className="w-5 h-5 mr-2" />
                    Adicionar {formatCurrency(totalPrice)}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
