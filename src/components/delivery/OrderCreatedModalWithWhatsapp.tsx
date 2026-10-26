'use client'

import React, { useState } from 'react'
import { CheckCircle2, Copy, Check, MessageSquare, Plus, ArrowRight, X } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { copyOrderToClipboard, getOrderWhatsappUrl, type OrderDataForWhatsapp } from '@/lib/order-whatsapp'
import toast from 'react-hot-toast'

interface Props {
  order: OrderDataForWhatsapp | null
  isOpen: boolean
  onClose: () => void
  onNewOrder: () => void
}

export default function OrderCreatedModalWithWhatsapp({ order, isOpen, onClose, onNewOrder }: Props) {
  const [copied, setCopied] = useState(false)

  if (!isOpen || !order) return null

  const handleCopy = async () => {
    const success = await copyOrderToClipboard(order)
    if (success) {
      setCopied(true)
      toast.success('Pedido copiado para a área de transferência!')
      setTimeout(() => setCopied(false), 3000)
    } else {
      toast.error('Não foi possível copiar automaticamente')
    }
  }

  const handleOpenWhatsapp = () => {
    const url = getOrderWhatsappUrl(order)
    window.open(url, '_blank')
  }

  const isDelivery = order.type === 'delivery'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden p-6 space-y-5">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-gray-900 dark:text-white">
            Pedido Realizado com Sucesso!
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Pedido <span className="font-bold text-gray-900 dark:text-white font-mono">#{order.orderNumber}</span> registrado no sistema e enviado para produção.
          </p>
        </div>

        {/* Resumo Card */}
        <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700/60 text-xs space-y-2">
          <div className="flex items-center justify-between pb-2 border-b border-gray-200 dark:border-gray-700">
            <span className="text-gray-500 dark:text-gray-400">Cliente:</span>
            <span className="font-bold text-gray-900 dark:text-white">{order.customerName}</span>
          </div>

          {order.customerPhone && (
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">WhatsApp:</span>
              <span className="font-mono text-gray-900 dark:text-white">{order.customerPhone}</span>
            </div>
          )}

          {isDelivery && order.customerAddress && (
            <div className="flex items-start justify-between gap-2">
              <span className="text-gray-500 dark:text-gray-400 shrink-0">Entrega:</span>
              <span className="text-right text-gray-900 dark:text-white font-medium">
                {order.customerAddress}, {order.addressNumber || 'S/N'}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-gray-700 font-bold">
            <span className="text-gray-900 dark:text-white">Total:</span>
            <span className="text-base text-primary-600 dark:text-primary-400 font-mono">
              {formatCurrency(order.total)}
            </span>
          </div>
        </div>

        {/* Link de Acompanhamento */}
        {order.id && (
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold block uppercase tracking-wider">
                🔗 Link de Acompanhamento do Pedido:
              </span>
              <span className="font-mono text-gray-700 dark:text-gray-300 truncate block text-[11px]">
                {typeof window !== 'undefined' ? `${window.location.origin}/pedido/${order.id}` : `/pedido/${order.id}`}
              </span>
            </div>
            <a
              href={`/pedido/${order.id}`}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-[10px] transition"
            >
              Abrir
            </a>
          </div>
        )}

        {/* WhatsApp Actions */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleOpenWhatsapp}
            className="w-full py-3.5 px-4 rounded-xl text-sm font-black flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white transition shadow-lg shadow-emerald-600/30 cursor-pointer"
          >
            <MessageSquare className="w-5 h-5 fill-current" />
            🟢 Enviar Mensagem no WhatsApp
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className={`w-full py-2 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition border cursor-pointer ${
              copied
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 text-emerald-600 dark:text-emerald-400'
                : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
            }`}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Texto copiado com link de acompanhamento!' : 'Copiar texto para área de transferência'}
          </button>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={onNewOrder}
            className="flex-1 py-2.5 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Novo Pedido
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold transition"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
