import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

export function parseBRLCurrency(value: string): number {
  const cleaned = value.replace(/[^\d,.-]/g, '').replace(',', '.')
  return parseFloat(cleaned) || 0
}

export function roundMoney(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100
}

export function parseOptionalCost(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const normalized = typeof value === 'string' ? value.trim().replace(',', '.') : String(value)
  if (!normalized) return null
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed < 0) return null
  return roundMoney(parsed)
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

export function formatPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, '')
  // BR mobile: 55 + DDD(2) + 9 + number(8) = 13 digits
  if (cleaned.length === 13 && cleaned.startsWith('55')) {
    return `+${cleaned.slice(0, 2)} (${cleaned.slice(2, 4)}) ${cleaned.slice(4, 9)}-${cleaned.slice(9)}`
  }
  // BR landline or old mobile without 9th digit: 55 + DDD(2) + number(8) = 12 digits
  if (cleaned.length === 12 && cleaned.startsWith('55')) {
    return `+${cleaned.slice(0, 2)} (${cleaned.slice(2, 4)}) ${cleaned.slice(4, 8)}-${cleaned.slice(8)}`
  }
  // Local BR mobile: DDD(2) + 9 + number(8) = 11 digits
  if (cleaned.length === 11) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 7)}-${cleaned.slice(7)}`
  }
  // Local BR landline: DDD(2) + number(8) = 10 digits
  if (cleaned.length === 10) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 6)}-${cleaned.slice(6)}`
  }
  return phone
}

export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date))
}

export function formatDateShort(date: Date | string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(date))
}

export function generateWhatsAppLink(phone: string, message: string): string {
  const cleaned = phone.replace(/\D/g, '')
  const phoneWithCountry = cleaned.startsWith('55') ? cleaned : `55${cleaned}`
  return `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(message)}`
}

export function getOrderStatusLabel(status: unknown): string {
  // Handle corrupted data where status is an object {status: '...'}
  const s = (typeof status === 'object' && status && 'status' in status)
    ? String((status as { status: string }).status)
    : String(status ?? 'novo')
  const labels: Record<string, string> = {
    novo: 'Novo Pedido',
    em_preparo: 'Em Preparo',
    comanda: 'Comanda',
    em_rota: 'Em Rota de Entrega',
    pronto_retirada: 'Pronto para Retirada',
    entregue: 'Entregue',
    cancelado: 'Cancelado',
  }
  return labels[s] || s
}

export function getOrderStatusColor(status: unknown): string {
  const s = (typeof status === 'object' && status && 'status' in status)
    ? String((status as { status: string }).status)
    : String(status ?? 'novo')
  const colors: Record<string, string> = {
    novo: 'bg-blue-100 text-blue-800',
    em_preparo: 'bg-yellow-100 text-yellow-800',
    comanda: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400',
    em_rota: 'bg-purple-100 text-purple-800',
    pronto_retirada: 'bg-orange-100 text-orange-800',
    entregue: 'bg-green-100 text-green-800',
    cancelado: 'bg-red-100 text-red-800',
  }
  return colors[s] || 'bg-gray-100 text-gray-800'
}

export function getPaymentMethodLabel(method: string): string {
  const labels: Record<string, string> = {
    pix: 'PIX',
    dinheiro: 'Dinheiro',
    cartao_credito: 'Cartão de Crédito',
    cartao_debito: 'Cartão de Débito',
  }
  return labels[method] || method
}
