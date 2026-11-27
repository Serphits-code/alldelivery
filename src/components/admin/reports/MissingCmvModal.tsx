'use client'

import { useState } from 'react'
import { Check, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatBRL } from '@/components/admin/reports/ChartSetup'
import type { ProductReportRow } from '@/lib/reports'

interface Props {
  items: ProductReportRow[]
  onClose: () => void
  onSaved: () => void
}

export function MissingCmvModal({ items, onClose, onSaved }: Props) {
  const [costs, setCosts] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({})

  const handleSaveOne = async (item: ProductReportRow) => {
    const raw = (costs[item.id] ?? '').trim()
    if (!raw) {
      toast.error(`Informe o custo de ${item.name}`)
      return
    }
    const parsed = Number(raw.replace(',', '.'))
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error('Informe um valor válido')
      return
    }
    setSavingId(item.id)
    try {
      const res = await fetch(`/api/admin/products/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ costPrice: parsed }),
      })
      if (!res.ok) throw new Error('Erro ao salvar')
      setSavedIds((prev) => ({ ...prev, [item.id]: true }))
      toast.success(`CMV de ${item.name} salvo!`)
      onSaved()
    } catch {
      toast.error('Não foi possível salvar o custo')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b dark:border-gray-700">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              Cadastro Rápido de CMV (Produtos sem Custo)
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Ordenados por maior impacto no faturamento do período. Preencha os principais para completar seu DRE.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-center text-gray-500 py-8">
              Todos os produtos vendidos já possuem CMV cadastrado!
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm text-gray-900 dark:text-white truncate">{item.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {item.categoryName} · Venda: {formatBRL(item.currentPrice)} · No período: {item.units} un (
                    {formatBRL(item.totalRevenue)})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Custo R$"
                    value={costs[item.id] ?? ''}
                    onChange={(e) => setCosts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    className="input w-24 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveOne(item)}
                    disabled={savingId === item.id || savedIds[item.id]}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                      savedIds[item.id]
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : 'btn-primary'
                    }`}
                  >
                    {savedIds[item.id] ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Salvo
                      </>
                    ) : savingId === item.id ? (
                      'Salvando...'
                    ) : (
                      'Salvar'
                    )}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
