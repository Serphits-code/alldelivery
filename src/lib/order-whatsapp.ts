import { formatCurrency } from '@/lib/utils'

export interface OrderItemForWhatsapp {
  name: string
  quantity: number
  price?: number
  flavors?: string[]
  extras?: Array<{ name: string; price?: number; quantity?: number }>
  complements?: string[]
  observations?: string | null
}

export interface OrderDataForWhatsapp {
  id?: string | null
  orderNumber: number | string
  customerName: string
  customerPhone?: string | null
  customerAddress?: string | null
  addressNumber?: string | null
  reference?: string | null
  items: OrderItemForWhatsapp[]
  subtotal: number
  deliveryFee: number
  total: number
  paymentMethod?: string | null
  changeFor?: number | null
  observations?: string | null
  type?: string
  deliveryZoneName?: string | null
  trackingUrl?: string | null
  storeName?: string | null
}

export function formatOrderForWhatsapp(order: OrderDataForWhatsapp): string {
  const isDelivery = order.type === 'delivery'
  const lines: string[] = []
  const storeLabel = (order.storeName || process.env.NEXT_PUBLIC_APP_NAME || 'AllDelivery').trim().toUpperCase()

  lines.push(`🛵 *PEDIDO #${order.orderNumber} — ${storeLabel}*`)
  lines.push(`----------------------------------------`)
  lines.push(`👤 *Cliente:* ${order.customerName}`)
  if (order.customerPhone) {
    lines.push(`📱 *Telefone/WhatsApp:* ${order.customerPhone}`)
  }

  if (isDelivery && order.customerAddress) {
    const fullAddr = [order.customerAddress, order.addressNumber ? `nº ${order.addressNumber}` : ''].filter(Boolean).join(', ')
    lines.push(`📍 *Endereço de Entrega:* ${fullAddr}`)
    if (order.reference) {
      lines.push(`📌 *Referência / Comp.:* ${order.reference}`)
    }
  } else if (!isDelivery) {
    lines.push(`📦 *Tipo:* Retirada / Balcão`)
  }

  // Link de rastreamento / acompanhamento do pedido
  const baseUrl = (typeof window !== 'undefined' && window.location.origin
    ? window.location.origin
    : (process.env.NEXT_PUBLIC_APP_URL || '')
  ).replace(/\/+$/, '')
  const trackingLink = order.trackingUrl || (order.id && baseUrl ? `${baseUrl}/pedido/${order.id}` : null)

  if (trackingLink) {
    lines.push(`🔗 *Acompanhe seu pedido em tempo real:*`)
    lines.push(trackingLink)
  }

  lines.push(`----------------------------------------`)
  lines.push(`🛒 *ITENS DO PEDIDO:*`)

  for (const item of order.items) {
    let itemLine = `• ${item.quantity}x ${item.name}`
    if (item.flavors && item.flavors.length > 0) {
      itemLine += ` (${item.flavors.join(' / ')})`
    }
    if (item.price != null && item.price > 0) {
      itemLine += ` - ${formatCurrency(item.price * item.quantity)}`
    }
    lines.push(itemLine)

    if (item.extras && item.extras.length > 0) {
      for (const ex of item.extras) {
        const qty = ex.quantity && ex.quantity > 1 ? `${ex.quantity}x ` : ''
        const exPrice = ex.price ? ` (${formatCurrency(ex.price)})` : ''
        lines.push(`   + ${qty}${ex.name}${exPrice}`)
      }
    }

    if (item.complements && item.complements.length > 0) {
      lines.push(`   * ${item.complements.join(', ')}`)
    }

    if (item.observations && item.observations.trim()) {
      lines.push(`   Obs: _${item.observations.trim()}_`)
    }
  }

  lines.push(`----------------------------------------`)
  lines.push(`Subtotal: ${formatCurrency(order.subtotal)}`)

  if (isDelivery && order.deliveryFee > 0) {
    const zoneStr = order.deliveryZoneName ? ` (${order.deliveryZoneName})` : ''
    lines.push(`🛵 Taxa de Entrega${zoneStr}: ${formatCurrency(order.deliveryFee)}`)
  }

  lines.push(`💰 *TOTAL: ${formatCurrency(order.total)}*`)

  let payLabel = 'Dinheiro'
  const pm = (order.paymentMethod || 'dinheiro').toLowerCase()
  if (pm.includes('pix')) payLabel = 'PIX'
  else if (pm.includes('crédito') || pm.includes('credito')) payLabel = 'Cartão de Crédito'
  else if (pm.includes('débito') || pm.includes('debito')) payLabel = 'Cartão de Débito'

  if (pm.includes('dinheiro') && order.changeFor && order.changeFor > order.total) {
    lines.push(`💳 *Pagamento:* ${payLabel} (Troco para ${formatCurrency(order.changeFor)})`)
  } else {
    lines.push(`💳 *Pagamento:* ${payLabel}`)
  }

  if (order.observations && order.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim()) {
    lines.push(`📝 *Observações:* ${order.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim()}`)
  }

  lines.push(`⏱️ *Previsão:* 30 a 50 min`)
  lines.push(`----------------------------------------`)
  lines.push(`_Obrigado pela preferência! Qualquer dúvida, estamos à disposição._`)

  return lines.join('\n')
}

export function copyOrderToClipboard(order: OrderDataForWhatsapp): Promise<boolean> {
  const text = formatOrderForWhatsapp(order)
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false)
  }
  return Promise.resolve(false)
}

export function getOrderWhatsappUrl(order: OrderDataForWhatsapp): string {
  const text = formatOrderForWhatsapp(order)
  const phoneDigits = (order.customerPhone || '').replace(/\D/g, '')
  const fullPhone = phoneDigits.startsWith('55') ? phoneDigits : `55${phoneDigits}`
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(text)}`
}
