'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Monitor,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency } from '@/lib/utils'
import { isProductSoldOut } from '@/lib/product-availability'

interface ProductOption {
  id: string
  name: string
  slug: string
  price: number
  image: string | null
  active: boolean
  type: 'simples' | 'variavel'
  category: { id?: string; name: string; active?: boolean }
  flavors: Array<{ id?: string; name: string; price?: number | null; active: boolean }>
}

interface BannerItem {
  id: string
  title: string | null
  desktopImage: string | null
  mobileImage: string | null
  productId: string | null
  product: ProductOption | null
  order: number
  active: boolean
}

function applyLocalBannerOrder(items: BannerItem[]): BannerItem[] {
  return items.map((item, index) => ({
    ...item,
    order: index,
  }))
}

async function readImageDimensions(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new window.Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve(null)
    img.src = url
  })
}

function getAspectHint(
  dims: { width: number; height: number } | null,
  variant: 'desktop' | 'mobile'
): string | null {
  if (!dims || dims.width <= 0 || dims.height <= 0) return null
  const ratio = dims.width / dims.height

  if (variant === 'desktop') {
    const target = 16 / 9
    if (Math.abs(ratio - target) / target > 0.18) {
      return `Imagem com ${dims.width}×${dims.height}px. Para PC e tablet, o ideal é proporção 16:9 (ex.: 1920×1080).`
    }
    return null
  }

  if (Math.abs(ratio - 1) > 0.15) {
    return `Imagem com ${dims.width}×${dims.height}px. Para celular, o ideal é proporção 1:1 quadrada (ex.: 1080×1080).`
  }
  return null
}

interface BannerImageSlotProps {
  inputId: string
  label: string
  badge: string
  recommendedText: string
  aspectClass: string
  containerClassName?: string
  icon: 'desktop' | 'mobile'
  previewUrl: string | null
  hint: string | null
  onSelectFile: (file: File) => void
  onRemove: () => void
}

function BannerImageSlot({
  inputId,
  label,
  badge,
  recommendedText,
  aspectClass,
  containerClassName = '',
  icon,
  previewUrl,
  hint,
  onSelectFile,
  onRemove,
}: BannerImageSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const Icon = icon === 'desktop' ? Monitor : Smartphone

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (file.size > 15 * 1024 * 1024) {
      toast.error('A imagem deve ter no máximo 15MB')
      return
    }
    onSelectFile(file)
  }

  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-4 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
          <Icon className="w-4 h-4 text-primary-600" />
          {label}
        </span>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300">
          {badge}
        </span>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">{recommendedText}</p>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/*"
        onChange={handleChange}
        className="hidden"
      />

      <div className={`w-full ${containerClassName}`}>
        {previewUrl ? (
          <div className={`relative ${aspectClass} w-full rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-900 group`}>
            <img
              src={previewUrl}
              alt={`Prévia ${label}`}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-white text-gray-900 text-xs font-semibold hover:bg-gray-100 transition-colors shadow"
              >
                Trocar
              </button>
              <button
                type="button"
                onClick={onRemove}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors shadow"
              >
                Remover
              </button>
            </div>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remover imagem ${label}`}
              className="sm:hidden absolute top-2 right-2 w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center shadow"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={`w-full ${aspectClass} rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 hover:border-primary-500 dark:hover:border-primary-400 bg-white dark:bg-gray-900/70 flex flex-col items-center justify-center gap-2 px-4 text-center transition-colors`}
          >
            <Upload className="w-6 h-6 text-gray-400" />
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
              Clique para enviar imagem
            </span>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">
              Convertida automaticamente para WebP
            </span>
          </button>
        )}
      </div>

      {previewUrl && (
        <div className="mt-2 flex sm:hidden justify-end">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="text-xs font-medium text-primary-600 hover:underline"
          >
            Trocar imagem
          </button>
        </div>
      )}

      {hint && (
        <p className="mt-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5">
          {hint}
        </p>
      )}
    </div>
  )
}

export default function BannersPage() {
  const [banners, setBanners] = useState<BannerItem[]>([])
  const [products, setProducts] = useState<ProductOption[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<BannerItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [reorderingId, setReorderingId] = useState<string | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  // Form state
  const [title, setTitle] = useState('')
  const [productId, setProductId] = useState<string>('')
  const [productSearch, setProductSearch] = useState('')
  const [active, setActive] = useState(true)

  const [desktopFile, setDesktopFile] = useState<File | null>(null)
  const [desktopPreview, setDesktopPreview] = useState<string | null>(null)
  const [desktopRemoved, setDesktopRemoved] = useState(false)
  const [desktopHint, setDesktopHint] = useState<string | null>(null)

  const [mobileFile, setMobileFile] = useState<File | null>(null)
  const [mobilePreview, setMobilePreview] = useState<string | null>(null)
  const [mobileRemoved, setMobileRemoved] = useState(false)
  const [mobileHint, setMobileHint] = useState<string | null>(null)

  const objectUrlsRef = useRef<string[]>([])

  const trackObjectUrl = (url: string) => {
    objectUrlsRef.current.push(url)
    return url
  }

  const cleanupObjectUrls = () => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url)
    }
    objectUrlsRef.current = []
  }

  useEffect(() => {
    loadInitialData()
    return () => cleanupObjectUrls()
  }, [])

  const loadInitialData = async () => {
    setLoading(true)
    try {
      const [bannersRes, productsRes] = await Promise.all([
        fetch('/api/admin/banners'),
        fetch('/api/admin/products'),
      ])
      if (bannersRes.ok) setBanners(await bannersRes.json())
      if (productsRes.ok) setProducts(await productsRes.json())
    } finally {
      setLoading(false)
    }
  }

  const fetchBanners = async () => {
    const res = await fetch('/api/admin/banners')
    if (res.ok) setBanners(await res.json())
  }

  const resetForm = () => {
    cleanupObjectUrls()
    setEditing(null)
    setTitle('')
    setProductId('')
    setProductSearch('')
    setActive(true)
    setDesktopFile(null)
    setDesktopPreview(null)
    setDesktopRemoved(false)
    setDesktopHint(null)
    setMobileFile(null)
    setMobilePreview(null)
    setMobileRemoved(false)
    setMobileHint(null)
    setShowForm(false)
  }

  const openNewForm = () => {
    resetForm()
    setShowForm(true)
  }

  const handleEdit = (banner: BannerItem) => {
    resetForm()
    setEditing(banner)
    setTitle(banner.title || '')
    setProductId(banner.productId || '')
    setActive(banner.active)
    setDesktopPreview(banner.desktopImage)
    setMobilePreview(banner.mobileImage)
    setShowForm(true)
  }

  const handleSelectDesktopFile = async (file: File) => {
    const url = trackObjectUrl(URL.createObjectURL(file))
    setDesktopFile(file)
    setDesktopPreview(url)
    setDesktopRemoved(false)
    const dims = await readImageDimensions(url)
    setDesktopHint(getAspectHint(dims, 'desktop'))
  }

  const handleSelectMobileFile = async (file: File) => {
    const url = trackObjectUrl(URL.createObjectURL(file))
    setMobileFile(file)
    setMobilePreview(url)
    setMobileRemoved(false)
    const dims = await readImageDimensions(url)
    setMobileHint(getAspectHint(dims, 'mobile'))
  }

  const uploadBannerImage = async (file: File, preset: 'banner-desktop' | 'banner-mobile') => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('preset', preset)
    const res = await fetch('/api/upload', { method: 'POST', body: fd })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || 'Erro ao enviar imagem')
    }
    const data = await res.json()
    return data.url as string
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    const willHaveDesktop = Boolean(desktopFile || (!desktopRemoved && editing?.desktopImage))
    const willHaveMobile = Boolean(mobileFile || (!mobileRemoved && editing?.mobileImage))

    if (!willHaveDesktop && !willHaveMobile) {
      toast.error('Envie ao menos uma imagem (Desktop 16:9 ou Celular 1:1)')
      return
    }

    setSaving(true)
    try {
      let desktopImageUrl: string | null = desktopRemoved ? null : (editing?.desktopImage ?? null)
      let mobileImageUrl: string | null = mobileRemoved ? null : (editing?.mobileImage ?? null)

      if (desktopFile) {
        desktopImageUrl = await uploadBannerImage(desktopFile, 'banner-desktop')
      }
      if (mobileFile) {
        mobileImageUrl = await uploadBannerImage(mobileFile, 'banner-mobile')
      }

      const url = editing ? `/api/admin/banners/${editing.id}` : '/api/admin/banners'
      const method = editing ? 'PATCH' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || null,
          desktopImage: desktopImageUrl,
          mobileImage: mobileImageUrl,
          productId: productId || null,
          active,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Erro ao salvar banner')
      }

      toast.success(editing ? 'Banner atualizado' : 'Banner criado')
      resetForm()
      fetchBanners()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro inesperado ao salvar banner')
    } finally {
      setSaving(false)
    }
  }

  const handleMove = async (bannerId: string, direction: 'up' | 'down') => {
    if (reorderingId) return

    const currentIndex = banners.findIndex((b) => b.id === bannerId)
    if (currentIndex === -1) return

    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1
    if (targetIndex < 0 || targetIndex >= banners.length) return

    const previous = banners
    const reordered = [...banners]
    const [moved] = reordered.splice(currentIndex, 1)
    reordered.splice(targetIndex, 0, moved)

    setReorderingId(bannerId)
    setBanners(applyLocalBannerOrder(reordered))

    try {
      const res = await fetch('/api/admin/banners', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds: reordered.map((b) => b.id) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao reordenar banners')
      setBanners(data)
    } catch (error) {
      setBanners(previous)
      toast.error(error instanceof Error ? error.message : 'Erro ao reordenar banners')
    } finally {
      setReorderingId(null)
    }
  }

  const handleToggleActive = async (banner: BannerItem) => {
    if (togglingId) return
    setTogglingId(banner.id)
    try {
      const res = await fetch(`/api/admin/banners/${banner.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !banner.active }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Erro ao alterar status')
      }
      const updated = await res.json()
      setBanners((prev) => prev.map((item) => (item.id === banner.id ? updated : item)))
      toast.success(updated.active ? 'Banner ativado' : 'Banner pausado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao alterar status')
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async (banner: BannerItem) => {
    if (!confirm(`Excluir o banner "${banner.title || `#${banner.order + 1}`}"?`)) return

    const res = await fetch(`/api/admin/banners/${banner.id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Banner excluído')
      fetchBanners()
    } else {
      const data = await res.json().catch(() => ({}))
      toast.error(data.error || 'Erro ao excluir banner')
    }
  }

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase()
    if (!q) return products
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category?.name?.toLowerCase().includes(q)
    )
  }, [products, productSearch])

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  )

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Banners</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            Exibidos acima do cardápio online em carrossel: <strong>16:9</strong> em PC/Tablet e <strong>1:1</strong> em celulares.
          </p>
        </div>
        <button onClick={openNewForm} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" /> Novo Banner
        </button>
      </div>

      {/* Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                  {editing ? 'Editar Banner' : 'Novo Banner'}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Configure as artes para cada tela e escolha para qual produto o banner redireciona.
                </p>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="label">Título / Identificação (opcional)</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Promoção Smash Duplo + Refri"
                  className="input"
                />
              </div>

              {/* Dual responsive image slots */}
              <div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-7">
                    <BannerImageSlot
                      inputId="banner-desktop-input"
                      label="Desktop & Tablet"
                      badge="16:9 Widescreen"
                      recommendedText="Recomendado: 1920×1080px ou 1600×900px"
                      aspectClass="aspect-video"
                      icon="desktop"
                      previewUrl={desktopPreview}
                      hint={desktopHint}
                      onSelectFile={handleSelectDesktopFile}
                      onRemove={() => {
                        setDesktopFile(null)
                        setDesktopPreview(null)
                        setDesktopRemoved(true)
                        setDesktopHint(null)
                      }}
                    />
                  </div>
                  <div className="lg:col-span-5">
                    <BannerImageSlot
                      inputId="banner-mobile-input"
                      label="Celular"
                      badge="1:1 Quadrado"
                      recommendedText="Recomendado: 1080×1080px ou 800×800px"
                      aspectClass="aspect-square"
                      containerClassName="max-w-[220px]"
                      icon="mobile"
                      previewUrl={mobilePreview}
                      hint={mobileHint}
                      onSelectFile={handleSelectMobileFile}
                      onRemove={() => {
                        setMobileFile(null)
                        setMobilePreview(null)
                        setMobileRemoved(true)
                        setMobileHint(null)
                      }}
                    />
                  </div>
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                  Dica: para o melhor visual, envie ambas as proporções. Se apenas uma for enviada, ela será usada automaticamente como fallback no outro formato.
                </p>
              </div>

              {/* Product destination picker */}
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 dark:text-white">
                      Produto de redirecionamento
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Ao clicar no banner no cardápio, o cliente será levado diretamente para o produto escolhido.
                    </p>
                  </div>
                  {productId && (
                    <button
                      type="button"
                      onClick={() => setProductId('')}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      Remover vínculo
                    </button>
                  )}
                </div>

                {selectedProduct ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-lg bg-primary-50/80 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800">
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-white dark:bg-gray-800 flex-shrink-0">
                      {selectedProduct.image ? (
                        <img src={selectedProduct.image} alt={selectedProduct.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-lg">🍔</div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                        {selectedProduct.name}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {selectedProduct.category?.name} · {formatCurrency(selectedProduct.price)}
                      </p>
                    </div>
                    {isProductSoldOut(selectedProduct) && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">
                        Esgotado
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-gray-500 dark:text-gray-400 italic px-1">
                    Nenhum produto selecionado — o banner será exibido apenas como imagem informativa.
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Buscar produto cadastrado por nome ou categoria..."
                    className="input pl-9 text-sm"
                  />
                </div>

                <div className="max-h-52 overflow-y-auto divide-y dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
                  <button
                    type="button"
                    onClick={() => setProductId('')}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${
                      !productId
                        ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 font-semibold'
                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800'
                    }`}
                  >
                    <span>Sem redirecionamento (banner informativo)</span>
                    {!productId && <Check className="w-4 h-4 text-primary-600" />}
                  </button>

                  {filteredProducts.map((product) => {
                    const selected = product.id === productId
                    const soldOut = isProductSoldOut(product)
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => setProductId(product.id)}
                        className={`w-full px-3 py-2 text-left flex items-center gap-3 transition-colors ${
                          selected
                            ? 'bg-primary-50 dark:bg-primary-900/25'
                            : 'hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-md overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0">
                          {product.image ? (
                            <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-base">🍔</div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-gray-900 dark:text-white truncate">
                              {product.name}
                            </span>
                            {soldOut && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300">
                                Indisponível
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                            {product.category?.name} · {formatCurrency(product.price)}
                          </p>
                        </div>
                        {selected && <Check className="w-4 h-4 text-primary-600 flex-shrink-0" />}
                      </button>
                    )
                  })}

                  {filteredProducts.length === 0 && (
                    <div className="p-4 text-center text-xs text-gray-500 dark:text-gray-400">
                      Nenhum produto encontrado para &ldquo;{productSearch}&rdquo;.
                    </div>
                  )}
                </div>
              </div>

              {/* Active */}
              <label className="flex items-center gap-2.5 text-sm font-medium text-gray-700 dark:text-gray-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded text-primary-600"
                />
                Banner ativo no cardápio
              </label>

              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={saving} className="btn-primary flex-1">
                  {saving ? 'Salvando...' : editing ? 'Salvar Alterações' : 'Criar Banner'}
                </button>
                <button type="button" onClick={resetForm} disabled={saving} className="btn-secondary">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* List */}
      <div className="card">
        {loading ? (
          <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">
            Carregando banners...
          </div>
        ) : banners.length === 0 ? (
          <div className="py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-600 mx-auto flex items-center justify-center mb-3">
              <ImageIcon className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">
              Nenhum banner cadastrado
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-md mx-auto">
              Crie banners promocionais com versões para PC/Tablet (16:9) e Celular (1:1) e direcione seus clientes direto para um produto.
            </p>
            <button onClick={openNewForm} className="btn-primary mt-4">
              <Plus className="w-4 h-4 mr-2" /> Cadastrar primeiro banner
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Use as setas para definir a ordem do carrossel exibido no topo do cardápio.
            </p>

            <div className="divide-y dark:divide-gray-800">
              {banners.map((banner, index) => {
                const productUnavailable = banner.product
                  ? isProductSoldOut(banner.product) || banner.product.category?.active === false
                  : false

                return (
                  <div
                    key={banner.id}
                    className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center gap-4"
                  >
                    {/* Order & Thumbnails */}
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-800 text-xs font-bold text-gray-600 dark:text-gray-300">
                        #{index + 1}
                      </span>

                      {/* Desktop 16:9 preview */}
                      <div className="w-40 aspect-video rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 relative flex-shrink-0">
                        {banner.desktopImage ? (
                          <img
                            src={banner.desktopImage}
                            alt={banner.title || `Banner desktop ${index + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : banner.mobileImage ? (
                          <>
                            <img
                              src={banner.mobileImage}
                              alt={banner.title || `Banner desktop ${index + 1}`}
                              className="w-full h-full object-cover opacity-50"
                            />
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold text-white bg-black/40 px-1 text-center">
                              Fallback 1:1
                            </span>
                          </>
                        ) : null}
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-medium">
                          16:9
                        </span>
                      </div>

                      {/* Mobile 1:1 preview */}
                      <div className="w-[88px] aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 relative flex-shrink-0">
                        {banner.mobileImage ? (
                          <img
                            src={banner.mobileImage}
                            alt={banner.title || `Banner celular ${index + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : banner.desktopImage ? (
                          <>
                            <img
                              src={banner.desktopImage}
                              alt={banner.title || `Banner celular ${index + 1}`}
                              className="w-full h-full object-cover opacity-50"
                            />
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold text-white bg-black/40 px-1 text-center">
                              Fallback 16:9
                            </span>
                          </>
                        ) : null}
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-medium">
                          1:1
                        </span>
                      </div>
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-gray-900 dark:text-white truncate">
                          {banner.title || `Banner #${index + 1}`}
                        </h3>
                        <span
                          className={`badge ${
                            banner.active
                              ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                          }`}
                        >
                          {banner.active ? 'Ativo' : 'Pausado'}
                        </span>
                      </div>

                      <div className="mt-1.5 text-sm">
                        {banner.product ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-gray-500 dark:text-gray-400">Redireciona para:</span>
                            <Link
                              href={`/cardapio/${banner.product.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline"
                            >
                              {banner.product.name}
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            {productUnavailable && (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                                Produto esgotado/inativo (sem link no cardápio)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-gray-500">
                            Sem redirecionamento (apenas exibição)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 self-end lg:self-center">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(banner)}
                        disabled={togglingId === banner.id}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          banner.active ? 'bg-green-500' : 'bg-gray-400 dark:bg-gray-600'
                        }`}
                        title={banner.active ? 'Pausar banner' : 'Ativar banner'}
                        aria-label={banner.active ? 'Pausar banner' : 'Ativar banner'}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                            banner.active ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMove(banner.id, 'up')}
                        disabled={reorderingId !== null || index === 0}
                        className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Mover para cima"
                        aria-label={`Mover banner ${index + 1} para cima`}
                      >
                        <ArrowUp className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(banner.id, 'down')}
                        disabled={reorderingId !== null || index === banners.length - 1}
                        className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Mover para baixo"
                        aria-label={`Mover banner ${index + 1} para baixo`}
                      >
                        <ArrowDown className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(banner)}
                        className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
                        title="Editar banner"
                        aria-label="Editar banner"
                      >
                        <Pencil className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(banner)}
                        className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                        title="Excluir banner"
                        aria-label="Excluir banner"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
