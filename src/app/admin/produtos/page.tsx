'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Plus, Pencil, Trash2, Search, ChevronDown, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency } from '@/lib/utils'

interface Product {
  id: string
  name: string
  price: number
  costPrice?: number | null
  image: string | null
  active: boolean
  featured: boolean
  hasExtras: boolean
  type: 'simples' | 'variavel'
  category: { id?: string; name: string }
  complements: { complementId: string }[]
  flavors: Flavor[]
}

interface Flavor {
  id?: string
  name: string
  price?: number | null
  active: boolean
}

export default function ProductsPage() {
  const { data: session } = useSession()
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'

  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [cmvFilter, setCmvFilter] = useState<'all' | 'with' | 'without'>('all')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)

  // Form state
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [costPrice, setCostPrice] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [active, setActive] = useState(true)
  const [featured, setFeatured] = useState(false)
  const [hasExtras, setHasExtras] = useState(false)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageRemoved, setImageRemoved] = useState(false)
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([])
  const [selectedExtras, setSelectedExtras] = useState<string[]>([])
  const [selectedComplements, setSelectedComplements] = useState<string[]>([])
  const [productType, setProductType] = useState<'simples' | 'variavel'>('simples')
  const [maxFlavors, setMaxFlavors] = useState(1)
  const [flavors, setFlavors] = useState<Flavor[]>([])
  const [newFlavorName, setNewFlavorName] = useState('')
  const [newFlavorPrice, setNewFlavorPrice] = useState('')
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false)
  const [availabilityProduct, setAvailabilityProduct] = useState<Product | null>(null)
  const [availabilityActive, setAvailabilityActive] = useState(true)
  const [availabilityFlavors, setAvailabilityFlavors] = useState<Flavor[]>([])
  const [availabilitySaving, setAvailabilitySaving] = useState(false)

  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [ingredients, setIngredients] = useState<{ id: string; name: string }[]>([])
  const [extras, setExtras] = useState<{ id: string; name: string; price: number }[]>([])
  const [complements, setComplements] = useState<{ id: string; name: string; active: boolean }[]>([])

  useEffect(() => {
    fetchProducts()
    fetchOptions()
  }, [])

  const fetchProducts = async () => {
    const res = await fetch('/api/admin/products')
    if (res.ok) setProducts(await res.json())
  }

  const fetchOptions = async () => {
    const [catRes, ingRes, extRes, compRes] = await Promise.all([
      fetch('/api/admin/categories'),
      fetch('/api/admin/ingredients'),
      fetch('/api/admin/extras'),
      fetch('/api/admin/complements'),
    ])
    if (catRes.ok) setCategories(await catRes.json())
    if (ingRes.ok) setIngredients(await ingRes.json())
    if (extRes.ok) setExtras(await extRes.json())
    if (compRes.ok) setComplements(await compRes.json())
  }

  const resetForm = () => {
    setName('')
    setDescription('')
    setPrice('')
    setCostPrice('')
    setCategoryId('')
    setActive(true)
    setFeatured(false)
    setHasExtras(false)
    setImageFile(null)
    setImagePreview(null)
    setImageRemoved(false)
    setSelectedIngredients([])
    setSelectedExtras([])
    setSelectedComplements([])
    setProductType('simples')
    setMaxFlavors(1)
    setFlavors([])
    setNewFlavorName('')
    setNewFlavorPrice('')
    setEditing(null)
    setShowForm(false)
  }

  const handleEdit = async (product: Product) => {
    const res = await fetch(`/api/admin/products/${product.id}`)
    if (res.ok) {
      const full = await res.json()
      setEditing(full)
      setName(full.name)
      setDescription(full.description || '')
      setPrice(full.price.toString().replace('.', ','))
      setCostPrice(full.costPrice != null ? full.costPrice.toString().replace('.', ',') : '')
      setCategoryId(full.categoryId)
      setActive(full.active)
      setFeatured(full.featured)
      setHasExtras(full.hasExtras)
      setImagePreview(full.image)
      setImageRemoved(false)
      setSelectedIngredients(full.ingredients?.map((i: any) => i.ingredientId) || [])
      setSelectedExtras(full.extras?.map((e: any) => e.extraId) || [])
      setSelectedComplements(full.complements?.map((c: any) => c.complementId) || [])
      setProductType(full.type || 'simples')
      setMaxFlavors(full.maxFlavors || 1)
      setFlavors(full.flavors?.map((f: any) => ({ id: f.id, name: f.name, price: f.price, active: f.active ?? true })) || [])
      setShowForm(true)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      // 1. Upload image first if a new file was selected
      let imageUrl: string | null | undefined = imageRemoved ? null : (editing?.image ?? undefined)
      if (imageFile) {
        const fd = new FormData()
        fd.append('file', imageFile)
        const uploadRes = await fetch('/api/upload', { method: 'POST', body: fd })
        if (!uploadRes.ok) { toast.error('Erro ao enviar imagem'); return }
        const uploadData = await uploadRes.json()
        imageUrl = uploadData.url
      }

      // 2. Save product as JSON
      const body = {
        name,
        description,
        price: price.replace(',', '.'),
        ...(isAdmin ? { costPrice: costPrice.trim() ? costPrice.replace(',', '.') : null } : {}),
        categoryId,
        active,
        featured,
        hasExtras,
        type: productType,
        maxFlavors: productType === 'variavel' ? maxFlavors : 1,
        flavors: productType === 'variavel' ? flavors : [],
        image: imageUrl ?? null,
        ingredientIds: selectedIngredients,
        extraIds: selectedExtras,
        complementIds: selectedComplements,
      }

      const url = editing ? `/api/admin/products/${editing.id}` : '/api/admin/products'
      const method = editing ? 'PATCH' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (res.ok) {
        toast.success(editing ? 'Produto atualizado' : 'Produto criado')
        resetForm()
        fetchProducts()
      } else {
        const text = await res.text()
        let message = 'Erro ao salvar'
        try { message = JSON.parse(text).error || message } catch { /* use default */ }
        toast.error(message)
      }
    } catch (err) {
      console.error(err)
      toast.error('Erro inesperado ao salvar produto')
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Excluir este produto?')) return
    const res = await fetch(`/api/admin/products/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Produto excluído')
      fetchProducts()
    }
  }

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error('Imagem deve ter no máximo 10MB')
        return
      }
      setImageFile(file)
      setImagePreview(URL.createObjectURL(file))
    }
  }

  const handleAddFlavor = () => {
    const trimmed = newFlavorName.trim()
    if (!trimmed) return
    if (flavors.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error('Sabor já adicionado')
      return
    }
    const flavorPrice = newFlavorPrice ? parseFloat(newFlavorPrice.replace(',', '.')) : undefined
    setFlavors([...flavors, { name: trimmed, price: flavorPrice || null, active: true }])
    setNewFlavorName('')
    setNewFlavorPrice('')
  }

  const handleRemoveFlavor = (index: number) => {
    setFlavors(flavors.filter((_, i) => i !== index))
  }

  const handleToggleFlavorInForm = (index: number) => {
    setFlavors((prev) => prev.map((flavor, currentIndex) => currentIndex === index ? { ...flavor, active: !flavor.active } : flavor))
  }

  const handleSimpleAvailabilityToggle = async (product: Product) => {
    const res = await fetch(`/api/admin/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !product.active }),
    })

    if (res.ok) {
      toast.success(product.active ? 'Produto marcado como esgotado' : 'Produto marcado como disponível')
      fetchProducts()
      return
    }

    const data = await res.json().catch(() => ({}))
    toast.error(data.error || 'Erro ao atualizar disponibilidade')
  }

  const openAvailabilityModal = (product: Product) => {
    setAvailabilityProduct(product)
    setAvailabilityActive(product.active)
    setAvailabilityFlavors(product.flavors?.map((flavor) => ({ ...flavor, active: flavor.active ?? true })) || [])
    setShowAvailabilityModal(true)
  }

  const handleAvailabilitySave = async () => {
    if (!availabilityProduct) return
    setAvailabilitySaving(true)
    try {
      const res = await fetch(`/api/admin/products/${availabilityProduct.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          active: availabilityActive,
          flavors: availabilityFlavors.map((flavor) => ({
            name: flavor.name,
            price: flavor.price ?? null,
            active: flavor.active,
          })),
        }),
      })

      if (res.ok) {
        toast.success('Disponibilidade atualizada')
        setShowAvailabilityModal(false)
        setAvailabilityProduct(null)
        fetchProducts()
        return
      }

      const data = await res.json().catch(() => ({}))
      toast.error(data.error || 'Erro ao salvar disponibilidade')
    } finally {
      setAvailabilitySaving(false)
    }
  }

  const renderToggle = (checked: boolean, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-green-500' : 'bg-gray-400 dark:bg-gray-600'}`}
      aria-label={checked ? 'Marcar como esgotado' : 'Marcar como disponível'}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : 'translate-x-1'}`}
      />
    </button>
  )

  const getActiveFlavorCount = (product: Product) => (product.flavors || []).filter((flavor) => flavor.active !== false).length

  const parsedPrice = parseFloat(price.replace(',', '.'))
  const parsedCost = costPrice.trim() ? parseFloat(costPrice.replace(',', '.')) : null
  const hasValidPreview =
    isAdmin &&
    Number.isFinite(parsedPrice) &&
    parsedPrice > 0 &&
    parsedCost !== null &&
    Number.isFinite(parsedCost) &&
    parsedCost >= 0
  const previewProfit = hasValidPreview ? parsedPrice - parsedCost : 0
  const previewCmvPct = hasValidPreview ? (parsedCost / parsedPrice) * 100 : 0
  const previewMarginPct = hasValidPreview ? (previewProfit / parsedPrice) * 100 : 0
  const previewMarkup = hasValidPreview && parsedCost > 0 ? parsedPrice / parsedCost : null

  const withCmvCount = products.filter((p) => p.costPrice != null).length

  const filtered = products.filter((p) => {
    if (!p.name.toLowerCase().includes(search.toLowerCase())) return false
    if (categoryFilter && p.category?.name !== categoryFilter) return false
    if (isAdmin && cmvFilter === 'with' && p.costPrice == null) return false
    if (isAdmin && cmvFilter === 'without' && p.costPrice != null) return false
    return true
  })

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Produtos</h1>
          {isAdmin && products.length > 0 && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {withCmvCount} de {products.length} produtos com CMV cadastrado
            </p>
          )}
        </div>
        <button
          onClick={() => { resetForm(); setShowForm(true) }}
          className="btn-primary"
        >
          <Plus className="w-4 h-4 mr-2" /> Novo Produto
        </button>
      </div>

      {/* Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold dark:text-white mb-4">
              {editing ? 'Editar Produto' : 'Novo Produto'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="label">Nome</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input" required />
                </div>
                <div className="col-span-2">
                  <label className="label">Descrição</label>
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="input resize-none h-20" />
                </div>
                <div>
                  <label className="label">Preço de Venda (R$)</label>
                  <input type="text" value={price} onChange={(e) => setPrice(e.target.value)} className="input" placeholder="0,00" required />
                </div>
                {isAdmin && (
                  <div>
                    <label className="label">Custo / CMV (R$)</label>
                    <input
                      type="text"
                      value={costPrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                      className="input"
                      placeholder="Ex: 9,36"
                    />
                  </div>
                )}
                <div className={isAdmin ? 'col-span-2' : ''}>
                  <label className="label">Categoria</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input" required>
                    <option value="">Selecione...</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                {hasValidPreview && (
                  <div
                    className={`col-span-2 rounded-lg border p-3 text-sm ${
                      previewCmvPct <= 40
                        ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/30'
                        : previewCmvPct <= 60
                          ? 'border-amber-200 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/30'
                          : 'border-red-200 bg-red-50/80 dark:border-red-800 dark:bg-red-950/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-gray-800 dark:text-gray-200">
                        Calculadora de Margem (CMV)
                      </span>
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          previewCmvPct <= 40
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                            : previewCmvPct <= 60
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                              : 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'
                        }`}
                      >
                        {previewCmvPct <= 40 ? 'Margem Excelente' : previewCmvPct <= 60 ? 'Margem Moderada' : 'CMV Alto — Atenção'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2 pt-2 border-t border-black/10 dark:border-white/10">
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Lucro Unitário</p>
                        <p className={`font-bold ${previewProfit >= 0 ? 'text-gray-900 dark:text-white' : 'text-red-600'}`}>
                          {formatCurrency(previewProfit)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Margem Bruta</p>
                        <p className="font-bold text-gray-900 dark:text-white">{previewMarginPct.toFixed(1).replace('.', ',')}%</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">CMV %</p>
                        <p className="font-bold text-gray-900 dark:text-white">{previewCmvPct.toFixed(1).replace('.', ',')}%</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Markup</p>
                        <p className="font-bold text-gray-900 dark:text-white">
                          {previewMarkup !== null ? `${previewMarkup.toFixed(2).replace('.', ',')}x` : '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Image */}
              <div>
                <label className="label">Imagem do produto</label>
                <p className="text-xs text-gray-400 dark:text-gray-500 mb-1.5">Qualquer formato — será convertida automaticamente para WebP</p>
                <input type="file" accept="image/*" onChange={handleImageChange} className="input" />
                {imagePreview && (
                  <div className="mt-2 w-32 h-32 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 relative group">
                    <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => { setImagePreview(null); setImageFile(null); setImageRemoved(true) }}
                      className="absolute top-1 right-1 w-6 h-6 bg-red-600 hover:bg-red-700 text-white rounded-full flex items-center justify-center text-xs font-bold shadow-md opacity-80 group-hover:opacity-100 transition-opacity"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>

              {/* Toggles */}
              <div className="flex gap-6">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded" />
                  Ativo
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} className="rounded" />
                  Destaque
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={hasExtras} onChange={(e) => setHasExtras(e.target.checked)} className="rounded" />
                  Adicionais
                </label>
              </div>

              {/* Product Type Toggle */}
              <div>
                <label className="label mb-2">Tipo de Produto</label>
                <div className="flex rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                  <button type="button"
                    onClick={() => setProductType('simples')}
                    className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                      productType === 'simples'
                        ? 'bg-primary-600 text-white'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                    }`}>
                    Simples
                  </button>
                  <button type="button"
                    onClick={() => setProductType('variavel')}
                    className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                      productType === 'variavel'
                        ? 'bg-primary-600 text-white'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                    }`}>
                    Variável (Sabores)
                  </button>
                </div>
              </div>

              {/* Flavors Section (only for variable products) */}
              {productType === 'variavel' && (
                <div className="rounded-lg border border-purple-200 dark:border-purple-800 overflow-hidden">
                  <div className="px-4 py-3 bg-purple-50 dark:bg-purple-900/20">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-purple-700 dark:text-purple-400">🍕 Sabores ({flavors.length} cadastrados)</span>
                    </div>
                    <div className="flex items-center gap-2 mb-2">
                      <label className="text-xs text-purple-600 dark:text-purple-400 whitespace-nowrap">Máx. sabores por pedido:</label>
                      <input type="number" min={1} max={flavors.length || 10} value={maxFlavors}
                        onChange={(e) => setMaxFlavors(parseInt(e.target.value) || 1)}
                        className="input w-20 text-center text-sm py-1" />
                    </div>
                  </div>
                  <div className="p-3 border-t border-purple-200 dark:border-purple-800">
                    {/* Add flavor form */}
                    <div className="flex gap-2 mb-3">
                      <input type="text" value={newFlavorName}
                        onChange={(e) => setNewFlavorName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddFlavor() } }}
                        placeholder="Nome do sabor"
                        className="input flex-1 text-sm py-1.5" />
                      <input type="text" value={newFlavorPrice}
                        onChange={(e) => setNewFlavorPrice(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddFlavor() } }}
                        placeholder="Preço (opcional)"
                        className="input w-28 text-sm py-1.5" />
                      <button type="button" onClick={handleAddFlavor}
                        className="px-3 py-1.5 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700 transition-colors">
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    {/* Flavor list */}
                    {flavors.length === 0 ? (
                      <p className="text-xs text-gray-400 dark:text-gray-500 text-center py-2">Nenhum sabor cadastrado. Adicione acima.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {flavors.map((flavor, idx) => (
                          <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                            <div>
                              <span className="text-sm text-gray-800 dark:text-gray-200">{flavor.name}</span>
                              <div className="mt-1">
                                <button
                                  type="button"
                                  onClick={() => handleToggleFlavorInForm(idx)}
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${flavor.active ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}
                                >
                                  {flavor.active ? 'Disponível' : 'Indisponível'}
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {flavor.price != null && (
                                <span className="text-xs text-purple-600 dark:text-purple-400 font-medium">{formatCurrency(flavor.price)}</span>
                              )}
                              <button type="button" onClick={() => handleRemoveFlavor(idx)}
                                className="p-1 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors">
                                <X className="w-3.5 h-3.5 text-red-500" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Ingredients */}
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                <button type="button" className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  onClick={() => {
                    const el = document.getElementById('ingredients-panel')
                    el?.classList.toggle('hidden')
                  }}>
                  <span>🧅 Ingredientes ({selectedIngredients.length} selecionados)</span>
                  <ChevronDown className="w-4 h-4 text-gray-400" />
                </button>
                <div id="ingredients-panel" className="p-3 border-t border-gray-200 dark:border-gray-700">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                    {ingredients.map((ing) => {
                      const checked = selectedIngredients.includes(ing.id)
                      return (
                        <label key={ing.id}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${
                            checked ? 'border-primary-400 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}>
                          <input type="checkbox" checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedIngredients([...selectedIngredients, ing.id])
                              else setSelectedIngredients(selectedIngredients.filter((i) => i !== ing.id))
                            }}
                            className="rounded text-primary-600 sr-only"
                          />
                          {checked ? '✓ ' : ''}{ing.name}
                        </label>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Extras selection */}
              {hasExtras && (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                  <button type="button" className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                    onClick={() => {
                      const el = document.getElementById('extras-panel')
                      el?.classList.toggle('hidden')
                    }}>
                    <span>➕ Adicionais ({selectedExtras.length} selecionados)</span>
                    <ChevronDown className="w-4 h-4 text-gray-400" />
                  </button>
                  <div id="extras-panel" className="p-3 border-t border-gray-200 dark:border-gray-700">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                      {extras.map((ext) => {
                        const checked = selectedExtras.includes(ext.id)
                        return (
                          <label key={ext.id}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${
                              checked ? 'border-green-400 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                            }`}>
                            <span className="flex items-center gap-2">
                              <input type="checkbox" checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedExtras([...selectedExtras, ext.id])
                                  else setSelectedExtras(selectedExtras.filter((i) => i !== ext.id))
                                }}
                                className="sr-only"
                              />
                              {checked ? '✓ ' : ''}{ext.name}
                            </span>
                            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">+{formatCurrency(ext.price)}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Complements selection */}
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                <button type="button" className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  onClick={() => {
                    const el = document.getElementById('complements-panel')
                    el?.classList.toggle('hidden')
                  }}>
                  <span>🧩 Complementos ({selectedComplements.length} selecionados)</span>
                  <ChevronDown className="w-4 h-4 text-gray-400" />
                </button>
                <div id="complements-panel" className="p-3 border-t border-gray-200 dark:border-gray-700">
                  {complements.length === 0 ? (
                    <p className="text-xs text-gray-400 dark:text-gray-500 text-center py-2">Nenhum complemento cadastrado. Cadastre em Complementos.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                      {complements.map((comp) => {
                        const checked = selectedComplements.includes(comp.id)
                        return (
                          <label key={comp.id}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${
                              checked ? 'border-teal-400 bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-400' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                            }`}>
                            <input type="checkbox" checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedComplements([...selectedComplements, comp.id])
                                else setSelectedComplements(selectedComplements.filter((i) => i !== comp.id))
                              }}
                              className="rounded text-teal-600 sr-only"
                            />
                            {checked ? '✓ ' : ''}{comp.name}
                            {!comp.active && <span className="text-[11px] text-gray-400">(indisponível)</span>}
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button type="submit" className="btn-primary flex-1">
                  {editing ? 'Salvar Alterações' : 'Criar Produto'}
                </button>
                <button type="button" onClick={resetForm} className="btn-secondary">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar produto..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input pl-10"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="input w-auto min-w-[160px]"
        >
          <option value="">Todas categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </select>
        {isAdmin && (
          <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900">
            {[
              { id: 'all' as const, label: 'Todos' },
              { id: 'with' as const, label: 'Com CMV' },
              { id: 'without' as const, label: 'Sem CMV' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCmvFilter(opt.id)}
                className={`px-3 py-2 text-xs font-medium transition-colors ${
                  cmvFilter === opt.id
                    ? 'bg-primary-600 text-white'
                    : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700 text-left">
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Produto</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Categoria</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Preço</th>
              {isAdmin && (
                <>
                  <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Custo (CMV)</th>
                  <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Lucro / Margem</th>
                </>
              )}
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Status</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-gray-700">
            {filtered.map((product) => {
              const hasCost = isAdmin && product.costPrice != null
              const unitProfit = hasCost ? product.price - (product.costPrice as number) : null
              const cmvPct = hasCost && product.price > 0 ? ((product.costPrice as number) / product.price) * 100 : null
              const marginPct = hasCost && product.price > 0 && unitProfit !== null ? (unitProfit / product.price) * 100 : null

              return (
              <tr key={product.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                <td className="py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 overflow-hidden flex-shrink-0">
                      {product.image ? (
                        <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="flex items-center justify-center h-full text-lg">🍔</span>
                      )}
                    </div>
                    <span className="font-medium text-gray-900 dark:text-white">{product.name}</span>
                    {product.type === 'variavel' && (
                      <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400">Variável</span>
                    )}
                    {product.featured && (
                      <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">⭐ Destaque</span>
                    )}
                    {product.complements?.length > 0 && (
                      <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400">🧩 {product.complements.length}</span>
                    )}
                  </div>
                </td>
                <td className="py-3 text-gray-600 dark:text-gray-400">{product.category.name}</td>
                <td className="py-3 text-gray-900 dark:text-white font-medium">{formatCurrency(product.price)}</td>
                {isAdmin && (
                  <>
                    <td className="py-3">
                      {hasCost ? (
                        <span className="text-gray-700 dark:text-gray-300 font-medium">
                          {formatCurrency(product.costPrice as number)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEdit(product)}
                          className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-primary-50 hover:text-primary-600 transition-colors"
                        >
                          Sem CMV
                        </button>
                      )}
                    </td>
                    <td className="py-3">
                      {hasCost && unitProfit !== null && cmvPct !== null && marginPct !== null ? (
                        <div className="flex flex-col">
                          <span className={`font-semibold ${unitProfit >= 0 ? 'text-gray-900 dark:text-white' : 'text-red-600'}`}>
                            {formatCurrency(unitProfit)}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              cmvPct <= 40
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : cmvPct <= 60
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            Margem {marginPct.toFixed(1).replace('.', ',')}% · CMV {cmvPct.toFixed(1).replace('.', ',')}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400 dark:text-gray-500">—</span>
                      )}
                    </td>
                  </>
                )}
                <td className="py-3">
                  <div className="flex items-center gap-3">
                    {renderToggle(product.active, () => {
                      if (product.type === 'variavel') {
                        openAvailabilityModal(product)
                        return
                      }
                      handleSimpleAvailabilityToggle(product)
                    })}
                    <div className="flex flex-col">
                      <span className={`text-xs font-medium ${product.active ? 'text-green-600 dark:text-green-400' : 'text-gray-500 dark:text-gray-400'}`}>
                        {product.active ? 'Disponível' : 'Esgotado'}
                      </span>
                      {product.type === 'variavel' && (
                        <button
                          type="button"
                          onClick={() => openAvailabilityModal(product)}
                          className="text-left text-[11px] text-purple-600 hover:text-purple-700 dark:text-purple-400"
                        >
                          {getActiveFlavorCount(product)}/{product.flavors.length} sabores ativos
                        </button>
                      )}
                    </div>
                  </div>
                </td>
                <td className="py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => handleEdit(product)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded">
                      <Pencil className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                    </button>
                    <button onClick={() => handleDelete(product.id)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded">
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </button>
                  </div>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {showAvailabilityModal && availabilityProduct && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Disponibilidade do produto</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">{availabilityProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={() => { setShowAvailabilityModal(false); setAvailabilityProduct(null) }}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
              >
                <X className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              </button>
            </div>

            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 mb-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">Produto no cardápio</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">Quando desligado, aparece como esgotado.</p>
                </div>
                {renderToggle(availabilityActive, () => setAvailabilityActive((prev) => !prev))}
              </div>
            </div>

            {availabilityProduct.type === 'variavel' && (
              <div className="rounded-lg border border-purple-200 dark:border-purple-800 overflow-hidden">
                <div className="px-4 py-3 bg-purple-50 dark:bg-purple-900/20 border-b border-purple-200 dark:border-purple-800">
                  <p className="font-medium text-purple-700 dark:text-purple-400">Sabores</p>
                  <p className="text-sm text-purple-600 dark:text-purple-300">Controle sabores indisponíveis sem tirar o produto inteiro do ar.</p>
                </div>
                <div className="p-3 space-y-2 max-h-72 overflow-y-auto">
                  {availabilityFlavors.length === 0 && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">Nenhum sabor cadastrado.</p>
                  )}
                  {availabilityFlavors.map((flavor, index) => (
                    <div key={`${flavor.name}-${index}`} className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2">
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{flavor.name}</p>
                        {flavor.price != null && (
                          <p className="text-xs text-purple-600 dark:text-purple-400">{formatCurrency(flavor.price)}</p>
                        )}
                      </div>
                      {renderToggle(flavor.active, () => {
                        setAvailabilityFlavors((prev) => prev.map((current, currentIndex) => currentIndex === index ? { ...current, active: !current.active } : current))
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-3 pt-5">
              <button type="button" onClick={handleAvailabilitySave} className="btn-primary flex-1" disabled={availabilitySaving}>
                {availabilitySaving ? 'Salvando...' : 'Salvar disponibilidade'}
              </button>
              <button
                type="button"
                onClick={() => { setShowAvailabilityModal(false); setAvailabilityProduct(null) }}
                className="btn-secondary"
                disabled={availabilitySaving}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
