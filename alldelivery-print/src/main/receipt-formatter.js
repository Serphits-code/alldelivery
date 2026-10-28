/**
 * Formata o cupom térmico para impressão silenciosa (HTML/CSS)
 * Compatível com impressoras de 80mm (padrão) e 58mm (estreita)
 * Otimizado para alto contraste térmico (letras nítidas/escuras),
 * alinhamento à esquerda sem corte na borda direita e créditos Almeida Estúdios.
 */

function escapeHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function formatPhone(phone) {
  if (!phone) return ''
  const cleaned = String(phone).replace(/\D/g, '')
  if (cleaned.length === 13 && cleaned.startsWith('55')) {
    return `+${cleaned.slice(0, 2)} (${cleaned.slice(2, 4)}) ${cleaned.slice(4, 9)}-${cleaned.slice(9)}`
  }
  if (cleaned.length === 12 && cleaned.startsWith('55')) {
    return `+${cleaned.slice(0, 2)} (${cleaned.slice(2, 4)}) ${cleaned.slice(4, 8)}-${cleaned.slice(8)}`
  }
  if (cleaned.length === 11) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 7)}-${cleaned.slice(7)}`
  }
  if (cleaned.length === 10) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 6)}-${cleaned.slice(6)}`
  }
  return phone
}


function formatReceiptHTML({
  title = 'COZINHA',
  order = {},
  items = [],
  storeName = 'Delícias da Quiteira',
  paperWidth = '80mm',
  showPrices = false,
  isTest = false,
}) {
  const is58mm = paperWidth === '58mm'
  // 65mm para 80mm (alinhado à esquerda evita espaço excessivo na esquerda e corte na direita)
  const maxWidth = is58mm ? '45mm' : '65mm'
  const baseFontSize = is58mm ? '11px' : '13px'
  const titleFontSize = is58mm ? '16px' : '19px'

  const formattedDate = new Date(order.createdAt || Date.now()).toLocaleString('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

  let orderTypeLabel = 'DELIVERY'
  if (order.comanda?.number || order.comandaNumber || (order.reference && /Mesa\s*#?[0-9]+/i.test(order.reference))) {
    const mMatch = order.reference ? order.reference.match(/Mesa\s*#?([0-9]+)/i) : null
    const mNum = order.comanda?.number || order.comandaNumber || (mMatch ? mMatch[1] : 'LOCAL')
    orderTypeLabel = `MESA #${mNum}`
  } else if (order.type === 'retirada') {
    orderTypeLabel = 'RETIRADA NO BALCÃO'
  } else if (order.type === 'rapido') {
    orderTypeLabel = 'BALCÃO / PEDIDO RÁPIDO'
  } else if (order.type === 'local' || order.comandaId) {
    orderTypeLabel = `MESA / COMANDA #${order.comanda?.number || order.comandaNumber || 'LOCAL'}`
  }

  const customerPhone = order.customerPhone || order.phone || ''
  const customerAddress = order.customerAddress || order.address || ''
  const addressNumber = order.addressNumber || ''
  const reference = order.reference && !order.reference.startsWith('OFFLINE-') ? order.reference : ''
  const isRetirada = order.type === 'retirada' || order.type === 'rapido'
  const isDelivery = order.type === 'delivery' || (!isRetirada && !order.comandaId && order.type !== 'local' && !!customerAddress)


  let itemsHtml = ''
  let itemsTotal = 0

  items.forEach((item) => {
    let extraSum = 0
    if (item.extras && item.extras.length > 0) {
      item.extras.forEach((e) => {
        extraSum += (Number(e.price || e.extra?.price || 0)) * (Number(e.quantity) || 1)
      })
    }
    const unitPrice = Number(item.unitPrice || item.price || 0)
    const qty = Number(item.quantity) || 1
    const itemSubtotal = item.totalPrice !== undefined && item.totalPrice !== null && Number(item.totalPrice) > 0
      ? Number(item.totalPrice)
      : (unitPrice + extraSum) * qty
    itemsTotal += itemSubtotal

    let extrasHtml = ''
    if (item.extras && item.extras.length > 0) {
      extrasHtml = item.extras
        .map((e) => {
          const name = e.nameSnapshot || e.extra?.name || e.name || 'Adicional'
          const exPrice = Number(e.price || e.extra?.price || 0)
          const price = showPrices && exPrice > 0 ? ` (+R$ ${exPrice.toFixed(2).replace('.', ',')})` : ''
          return `<div class="extra">+ ${e.quantity || 1}x ${escapeHtml(name)}${price}</div>`
        })
        .join('')
    }

    let complementsHtml = ''
    if (item.complements && item.complements.length > 0) {
      complementsHtml = item.complements
        .map((c) => {
          const name = c.complement?.name || c.name || 'Complemento'
          return `<div class="complement">+ ${escapeHtml(name)}</div>`
        })
        .join('')
    }

    let flavorsHtml = ''
    if (item.flavors) {
      try {
        const parsed = typeof item.flavors === 'string' ? JSON.parse(item.flavors) : item.flavors
        if (Array.isArray(parsed) && parsed.length > 0) {
          flavorsHtml = `<div class="flavors">Sabores: ${escapeHtml(parsed.join(', '))}</div>`
        }
      } catch {}
    }

    const obsHtml = item.observations
      ? `<div class="obs-box">OBS: ${escapeHtml(item.observations)}</div>`
      : ''

    const priceColumn = showPrices
      ? `<div class="price">R$ ${itemSubtotal.toFixed(2).replace('.', ',')}</div>`
      : ''

    itemsHtml += `
      <div class="item-row">
        <div class="item-main">
          <span class="qty">${qty}x</span>
          <span class="name">${escapeHtml(item.product?.name || item.name || 'Produto')}</span>
          ${priceColumn}
        </div>
        ${flavorsHtml}
        ${extrasHtml}
        ${complementsHtml}
        ${obsHtml}
      </div>
    `
  })

  let totalsHtml = ''
  const subtotal = order.subtotal || itemsTotal
  const deliveryFee = order.deliveryFee || 0
  const total = order.total || subtotal + deliveryFee
  const changeFor = order.changeFor ? Number(order.changeFor) : null
  const changeReturn = changeFor && changeFor > total ? changeFor - total : 0

  if (showPrices) {
    let changeRows = ''
    if (changeFor && changeFor > total) {
      changeRows = `
        <div class="total-row"><span>Pago pelo Cliente:</span><span>R$ ${changeFor.toFixed(2).replace('.', ',')}</span></div>
        <div class="total-row total-change-highlight" style="font-weight:900; font-size:${is58mm ? '12px' : '13px'}; border-top:1.5px dashed #000; padding-top:2px; margin-top:2px;">
          <span>TROCO A DEVOLVER:</span><span>R$ ${changeReturn.toFixed(2).replace('.', ',')}</span>
        </div>
      `
    } else if (changeFor) {
      changeRows = `<div class="total-row"><span>Troco para:</span><span>R$ ${changeFor.toFixed(2).replace('.', ',')}</span></div>`
    }

    let paymentsBreakdown = ''
    if (Array.isArray(order.settledPayments) && order.settledPayments.length > 0) {
      paymentsBreakdown = order.settledPayments
        .map(p => {
          const mLabel = p.method === 'dinheiro' ? 'Dinheiro' : p.method === 'pix' ? 'PIX' : p.method === 'cartao_debito' ? 'Débito' : p.method === 'cartao_credito' ? 'Crédito' : p.method
          const trInfo = p.changeFor ? ` (Troco p/ R$ ${Number(p.changeFor).toFixed(2).replace('.', ',')})` : ''
          return `<div class="total-row" style="font-size:${is58mm ? '10px' : '11px'}; color:#222;"><span>• ${escapeHtml(mLabel)}:</span><span>R$ ${Number(p.amount).toFixed(2).replace('.', ',')}${trInfo}</span></div>`
        })
        .join('')
    }

    totalsHtml = `
      <div class="divider"></div>
      <div class="totals-table">
        <div class="total-row"><span>Subtotal:</span><span>R$ ${subtotal.toFixed(2).replace('.', ',')}</span></div>
        ${deliveryFee > 0 ? `<div class="total-row"><span>Taxa Entrega:</span><span>R$ ${deliveryFee.toFixed(2).replace('.', ',')}</span></div>` : ''}
        <div class="total-row total-highlight"><span>TOTAL:</span><span>R$ ${total.toFixed(2).replace('.', ',')}</span></div>
        <div class="total-row"><span>Pagamento:</span><span>${escapeHtml((order.paymentMethod || 'DINHEIRO').toUpperCase())}</span></div>
        ${paymentsBreakdown}
        ${changeRows}
      </div>
    `
  }

  const generalObsHtml = order.observations
    ? `
      <div class="divider"></div>
      <div class="general-obs">
        <strong>OBS GERAL:</strong><br/>
        ${escapeHtml(order.observations)}
      </div>
    `
    : ''

  const testBannerHtml = isTest
    ? `<div class="test-banner">*** CUPOM DE TESTE DE IMPRESSÃO ***</div>`
    : ''

  const customerName = order.customerName ? String(order.customerName).trim() : ''

  let orderNumberDisplay = '#00'
  if (order.orderNumber) {
    orderNumberDisplay = `#${order.orderNumber}`
  } else if (order.displayId) {
    orderNumberDisplay = `#${order.displayId}`
  } else if (order.localSeq) {
    orderNumberDisplay = `#OFF-${String(order.localSeq).padStart(3, '0')}`
  } else if (order.localId) {
    const parts = String(order.localId).split('-')
    orderNumberDisplay = `#OFF-${parts[parts.length - 1]}`
  } else if (order.id) {
    orderNumberDisplay = `#${order.id.startsWith('cm') ? order.id.slice(-4) : order.id}`
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @page {
      margin: 0;
      size: ${paperWidth} auto;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      width: ${maxWidth};
      max-width: ${maxWidth};
      margin: 0;
      padding: 4px 1mm 24px 0.5mm;
      font-size: ${baseFontSize};
      color: #000;
      background: #fff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      font-weight: 600;
      line-height: 1.25;
      overflow-x: hidden;
      word-break: break-word;
      word-wrap: break-word;
    }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .bold { font-weight: 800; }
    
    .test-banner {
      background: #000;
      color: #fff;
      text-align: center;
      font-weight: 900;
      padding: 4px 2px;
      margin-bottom: 6px;
      font-size: 11px;
      letter-spacing: 0.5px;
      border-radius: 2px;
    }
    
    /* CABEÇALHO DO CARD */
    .card-title-box {
      border: 2px solid #000;
      padding: 5px 3px;
      text-align: center;
      margin-bottom: 6px;
      border-radius: 3px;
    }
    .card-title {
      font-size: ${titleFontSize};
      font-weight: 900;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      line-height: 1.15;
    }
    
    .store-name {
      font-size: ${is58mm ? '11px' : '13px'};
      font-weight: 700;
      margin-top: 1px;
    }
    
    .divider {
      border-top: 1px dashed #000;
      margin: 5px 0;
    }
    .divider-double {
      border-top: 2px solid #000;
      margin: 5px 0;
    }
    
    /* DADOS DO PEDIDO */
    .order-info {
      margin-bottom: 4px;
    }
    .order-header-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: ${is58mm ? '13px' : '15px'};
      font-weight: 900;
    }
    .order-type {
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .order-number {
      font-family: monospace;
      font-size: ${is58mm ? '15px' : '18px'};
    }
    .customer-row {
      margin-top: 2px;
      font-size: ${is58mm ? '11px' : '13px'};
      font-weight: 800;
      line-height: 1.2;
    }
    .customer-label {
      font-weight: 900;
      margin-right: 2px;
    }
    .customer-name {
      font-weight: 800;
      text-transform: uppercase;
    }
    .order-sub-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: ${is58mm ? '10px' : '11px'};
      font-weight: 600;
      margin-top: 2px;
    }
    .order-date {
      white-space: nowrap;
    }
    .order-phone {
      white-space: nowrap;
      font-weight: 800;
    }
    .delivery-address-box {
      border: 1.5px solid #000;
      border-radius: 3px;
      padding: 4px 3px;
      margin-top: 4px;
      font-size: ${is58mm ? '11px' : '12px'};
      line-height: 1.25;
      background: #fff;
    }
    .delivery-box-title {
      font-weight: 900;
      font-size: ${is58mm ? '10px' : '11px'};
      text-transform: uppercase;
      border-bottom: 1px dashed #000;
      padding-bottom: 2px;
      margin-bottom: 3px;
      letter-spacing: 0.5px;
    }
    .delivery-box-text {
      font-weight: 800;
      word-break: break-word;
    }
    .delivery-box-ref {
      font-weight: 700;
      margin-top: 2px;
      font-size: ${is58mm ? '10px' : '11px'};
    }

    
    /* ITENS */
    .items-container {
      margin-top: 6px;
    }
    .item-row {
      margin-bottom: 8px;
    }
    .item-main {
      display: flex;
      align-items: baseline;
      font-weight: 800;
      font-size: ${is58mm ? '13px' : '15px'};
      line-height: 1.2;
    }
    .qty {
      min-width: 24px;
      font-weight: 900;
    }
    .name {
      flex: 1;
      font-weight: 800;
      word-break: break-word;
    }
    .price {
      margin-left: 6px;
      font-weight: 800;
      white-space: nowrap;
    }
    .flavors {
      font-size: ${is58mm ? '11px' : '12px'};
      font-weight: 700;
      margin-left: 18px;
      margin-top: 2px;
    }
    .extra, .complement {
      font-size: ${is58mm ? '11px' : '12px'};
      font-weight: 700;
      margin-left: 18px;
      margin-top: 1px;
    }
    .item-obs {
      font-size: ${is58mm ? '10px' : '11px'};
      font-weight: 700;
      font-style: italic;
      margin-left: 18px;
      margin-top: 1px;
    }
    .obs-box {
      margin-left: 14px;
      margin-top: 3px;
      padding: 3px 5px;
      border: 2px solid #000;
      border-radius: 3px;
      font-weight: 800;
      font-size: ${is58mm ? '11px' : '12px'};
      background: #fff;
      color: #000;
      word-break: break-word;
    }
    
    /* OBSERVAÇÕES GERAIS */
    .general-obs {
      font-size: ${is58mm ? '11px' : '12px'};
      line-height: 1.25;
      padding: 2px 0;
    }
    
    /* TOTAIS */
    .totals-table {
      margin-top: 4px;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      font-size: ${is58mm ? '11px' : '12px'};
      font-weight: 700;
      margin-bottom: 2px;
    }
    .total-highlight {
      font-weight: 900;
      font-size: ${is58mm ? '13px' : '15px'};
      border-top: 2px solid #000;
      border-bottom: 2px solid #000;
      padding: 3px 0;
      margin: 4px 0;
    }
    
    /* RODAPÉ E CRÉDITOS */
    .footer-credit {
      margin-top: 12px;
      margin-bottom: 4px;
      text-align: center;
    }
    .developed-by {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      color: #000;
    }
    .agency-name {
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      color: #000;
      margin-top: 1px;
    }
    .footer-cut {
      margin-top: 8px;
      text-align: center;
      font-size: ${is58mm ? '10px' : '11px'};
      font-weight: 700;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  ${testBannerHtml}
  <div class="card-title-box">
    <div class="card-title">${escapeHtml(title)}</div>
    <div class="store-name">${escapeHtml(storeName)}</div>
  </div>

  <div class="order-info">
    <div class="order-header-row">
      <span class="order-type">${escapeHtml(orderTypeLabel)}</span>
      <span class="order-number">${escapeHtml(orderNumberDisplay)}</span>
    </div>
    ${customerName ? `
      <div class="customer-row">
        <span class="customer-label">CLIENTE:</span>
        <span class="customer-name">${escapeHtml(customerName)}</span>
      </div>
    ` : ''}
    <div class="order-sub-row">
      <span class="order-date">${formattedDate}</span>
      ${customerPhone ? `<span class="order-phone">TEL: ${escapeHtml(formatPhone(customerPhone))}</span>` : ''}
    </div>
    ${(order.operatorName || order.user?.name) ? `
      <div style="font-size: ${is58mm ? '10px' : '11px'}; font-weight: 800; margin-top: 2px; text-transform: uppercase;">
        ATENDENTE: ${escapeHtml(order.operatorName || order.user?.name)}
      </div>
    ` : ''}
    ${isRetirada ? `
      <div style="border: 2px solid #000; background: #000; color: #fff; text-align: center; font-weight: 900; padding: 4px 2px; margin-top: 5px; font-size: ${is58mm ? '12px' : '14px'}; letter-spacing: 0.5px; border-radius: 2px;">
        *** RETIRADA NO BALCÃO ***
      </div>
    ` : ''}
    ${(isDelivery && (customerAddress || reference)) ? `
      <div class="delivery-address-box">
        <div class="delivery-box-title">📍 DADOS DE ENTREGA:</div>
        <div class="delivery-box-text">
          <strong>END:</strong> ${escapeHtml(customerAddress || 'Endereço não informado')}${addressNumber ? `, Nº ${escapeHtml(addressNumber)}` : ''}
        </div>
        ${reference ? `
          <div class="delivery-box-ref"><strong>REF:</strong> ${escapeHtml(reference)}</div>
        ` : ''}
      </div>
    ` : ''}
  </div>

  <div class="divider-double"></div>

  <div class="items-container">
    ${itemsHtml}
  </div>

  ${totalsHtml}
  ${generalObsHtml}

  <div class="divider"></div>
  <div class="footer-credit">
    <div class="developed-by">DESENVOLVIDO POR:</div>
    <div class="agency-name">ALMEIDA ESTÚDIOS</div>
  </div>
  <div class="footer-cut">--- Fim da Comanda ---</div>
</body>
</html>
  `.trim()
}

function formatCurrencyBRL(val) {
  const num = Number(val) || 0
  return `R$ ${num.toFixed(2).replace('.', ',')}`
}

function formatComandaBillHTML({
  comanda = {},
  items = [],
  total = 0,
  subtotal = 0,
  storeName = 'Delícias da Quiteira',
  paperWidth = '80mm',
}) {
  const is58mm = paperWidth === '58mm'
  const maxWidth = is58mm ? '45mm' : '65mm'
  const baseFontSize = is58mm ? '11px' : '13px'
  const titleFontSize = is58mm ? '16px' : '18px'

  const formattedDate = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

  let itemsHtml = ''
  let itemsTotal = 0

  items.forEach((item) => {
    const unitPrice = Number(item.unitPrice || item.price || 0)
    let extrasTotal = 0
    let extrasHtml = ''
    if (item.extras && item.extras.length > 0) {
      extrasHtml = item.extras
        .map((e) => {
          const ePrice = Number(e.price || 0)
          const eQty = Number(e.quantity || 1)
          extrasTotal += ePrice * eQty
          return `<div class="extra">+ ${eQty}x ${escapeHtml(e.name || e.extra?.name || 'Adicional')} (${formatCurrencyBRL(ePrice * eQty)})</div>`
        })
        .join('')
    }

    let complementsHtml = ''
    if (item.complements && item.complements.length > 0) {
      complementsHtml = item.complements
        .map((c) => `<div class="complement">+ ${escapeHtml(c.complement?.name || c.name || '')}</div>`)
        .join('')
    }

    let flavorsHtml = ''
    if (item.flavors) {
      let fl = []
      if (Array.isArray(item.flavors)) fl = item.flavors
      else if (typeof item.flavors === 'string') {
        try { fl = JSON.parse(item.flavors) } catch {}
      }
      if (fl && fl.length > 0) {
        flavorsHtml = `<div class="flavor">Sabores: ${escapeHtml(fl.join(', '))}</div>`
      }
    }

    const qty = Number(item.quantity || 1)
    const itemTotal = item.totalPrice !== undefined && item.totalPrice !== null && Number(item.totalPrice) > 0
      ? Number(item.totalPrice)
      : (unitPrice + extrasTotal) * qty
    itemsTotal += itemTotal

    itemsHtml += `
      <div class="item-row">
        <div class="item-main">
          <span class="item-qty">${item.quantity}x</span>
          <span class="item-name">${escapeHtml(item.product?.name || item.name || 'Item')}</span>
          <span class="item-price">${formatCurrencyBRL(itemTotal)}</span>
        </div>
        ${flavorsHtml}
        ${extrasHtml}
        ${complementsHtml}
        ${item.observations ? `<div class="item-obs">Obs: ${escapeHtml(item.observations)}</div>` : ''}
      </div>
    `
  })

  const finalTotal = total || itemsTotal

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      font-size: ${baseFontSize};
      font-weight: 700;
      color: #000;
      background: #fff;
      width: 100%;
      max-width: ${maxWidth};
      margin: 0;
      padding: 0 4px 10px 0;
      line-height: 1.25;
      text-align: left;
    }
    .bill-header {
      text-align: center;
      border-bottom: 2px dashed #000;
      padding-bottom: 6px;
      margin-bottom: 6px;
    }
    .store-name {
      font-size: ${titleFontSize};
      font-weight: 900;
      letter-spacing: -0.5px;
    }
    .doc-type {
      font-size: ${is58mm ? '12px' : '14px'};
      font-weight: 900;
      margin-top: 2px;
      background: #000;
      color: #fff;
      padding: 2px 4px;
      display: inline-block;
      border-radius: 3px;
    }
    .not-fiscal {
      font-size: 10px;
      font-weight: 800;
      margin-top: 3px;
    }
    .meta-box {
      margin-bottom: 6px;
      font-size: ${baseFontSize};
    }
    .mesa-badge {
      font-size: ${is58mm ? '16px' : '18px'};
      font-weight: 900;
    }
    .meta-sub {
      font-size: 11px;
      color: #222;
      font-weight: 700;
    }
    .divider-double {
      border-bottom: 3px double #000;
      margin: 6px 0;
    }
    .divider-dash {
      border-bottom: 1px dashed #000;
      margin: 5px 0;
    }
    .items-container {
      margin-bottom: 6px;
    }
    .item-row {
      margin-bottom: 4px;
      font-size: ${baseFontSize};
    }
    .item-main {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-weight: 800;
    }
    .item-qty {
      font-weight: 900;
      margin-right: 4px;
    }
    .item-name {
      flex: 1;
      padding-right: 4px;
    }
    .item-price {
      font-weight: 900;
      white-space: nowrap;
    }
    .extra, .complement, .flavor, .item-obs {
      font-size: 11px;
      font-weight: 700;
      padding-left: 10px;
      color: #333;
    }
    .total-box {
      border-top: 2px solid #000;
      border-bottom: 2px solid #000;
      padding: 6px 0;
      margin-top: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .total-label {
      font-size: ${is58mm ? '13px' : '15px'};
      font-weight: 900;
    }
    .total-value {
      font-size: ${is58mm ? '17px' : '20px'};
      font-weight: 900;
      white-space: nowrap;
    }
    .instructions {
      text-align: center;
      font-size: 11px;
      font-weight: 800;
      margin: 8px 0 6px;
    }
    .footer-credit {
      text-align: center;
      margin-top: 8px;
    }
    .developed-by {
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    .agency-name {
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 0.5px;
    }
    .footer-cut {
      text-align: center;
      font-size: 9px;
      font-weight: 700;
      color: #555;
      margin-top: 4px;
    }
  </style>
</head>
<body>
  <div class="bill-header">
    <div class="store-name">${escapeHtml(storeName)}</div>
    <div class="doc-type">CONFERÊNCIA DE MESA</div>
    <div class="not-fiscal">*** NÃO É DOCUMENTO FISCAL ***</div>
  </div>

  <div class="meta-box">
    <div class="mesa-badge">MESA / COMANDA #${escapeHtml(comanda.number || comanda.comandaNumber || '00')}</div>
    ${comanda.responsibleName ? `<div class="meta-sub">RESPONSÁVEL: ${escapeHtml(comanda.responsibleName)}</div>` : ''}
    <div class="meta-sub">DATA: ${formattedDate}</div>
  </div>

  <div class="divider-double"></div>

  <div class="items-container">
    ${itemsHtml}
  </div>

  <div class="total-box">
    <span class="total-label">TOTAL A PAGAR:</span>
    <span class="total-value">${formatCurrencyBRL(finalTotal)}</span>
  </div>

  <div class="instructions">
    Por favor, dirija-se ao caixa para efetuar o pagamento.
  </div>

  <div class="divider-dash"></div>

  <div class="footer-credit">
    <div class="developed-by">DESENVOLVIDO POR:</div>
    <div class="agency-name">ALMEIDA ESTÚDIOS</div>
  </div>
  <div class="footer-cut">--- Fim da Conferência ---</div>
</body>
</html>
  `.trim()
}

function formatCashierOpenHTML({
  storeName = 'Delícias da Quiteira',
  paperWidth = '80mm',
  session = {},
  operatorName = 'Operador',
  initialAmount = 0,
}) {
  const is58mm = paperWidth === '58mm'
  const maxWidth = is58mm ? '45mm' : '65mm'
  const baseFontSize = is58mm ? '11px' : '13px'
  const titleFontSize = is58mm ? '16px' : '18px'

  const formattedDate = new Date(session.openedAt || Date.now()).toLocaleString('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @page { margin: 0; size: ${paperWidth} auto; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; }
    body {
      width: ${maxWidth};
      max-width: ${maxWidth};
      margin: 0;
      padding: 4px 1mm 24px 0.5mm;
      font-size: ${baseFontSize};
      color: #000;
      background: #fff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-weight: 600;
      line-height: 1.25;
    }
    .header { text-align: center; border: 2px solid #000; padding: 4px; border-radius: 3px; margin-bottom: 6px; }
    .store-name { font-size: ${is58mm ? '12px' : '14px'}; font-weight: 900; }
    .title { font-size: ${titleFontSize}; font-weight: 900; text-transform: uppercase; margin-top: 2px; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    .divider-double { border-top: 2px solid #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; margin-bottom: 4px; }
    .highlight-box { border: 1.5px solid #000; padding: 6px; text-align: center; margin: 8px 0; }
    .highlight-label { font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .highlight-value { font-size: ${is58mm ? '17px' : '20px'}; font-weight: 900; }
    .signature-area { margin-top: 24px; text-align: center; }
    .sig-line { border-top: 1px solid #000; width: 85%; margin: 0 auto 4px auto; }
    .sig-text { font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .footer-credit { margin-top: 12px; text-align: center; font-size: 9px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div class="store-name">${escapeHtml(storeName)}</div>
    <div class="title">ABERTURA DE CAIXA</div>
  </div>

  <div class="row"><span>DATA / HORA:</span><strong>${formattedDate}</strong></div>
  <div class="row"><span>OPERADOR:</span><strong>${escapeHtml(operatorName || session.operatorName || 'Não informado')}</strong></div>
  ${session.id ? `<div class="row" style="font-size:10px;"><span>SESSÃO:</span><span>#${escapeHtml(session.id.slice(-6).toUpperCase())}</span></div>` : ''}

  <div class="divider-double"></div>

  <div class="highlight-box">
    <div class="highlight-label">FUNDO DE CAIXA (VALOR INICIAL)</div>
    <div class="highlight-value">${formatCurrencyBRL(initialAmount ?? session.initialAmount ?? 0)}</div>
  </div>

  <div class="divider"></div>

  <div class="signature-area">
    <div class="sig-line"></div>
    <div class="sig-text">${escapeHtml(operatorName || session.operatorName || 'OPERADOR RESPONSÁVEL')}</div>
  </div>

  <div class="footer-credit">
    ALMEIDA ESTÚDIOS • GESTÃO DE CAIXA
  </div>
</body>
</html>
  `.trim()
}

function formatCashierTransactionHTML({
  storeName = 'Delícias da Quiteira',
  paperWidth = '80mm',
  transaction = {},
  operatorName = 'Operador',
  currentCashBalance = null,
}) {
  const is58mm = paperWidth === '58mm'
  const maxWidth = is58mm ? '45mm' : '65mm'
  const baseFontSize = is58mm ? '11px' : '13px'
  const titleFontSize = is58mm ? '16px' : '18px'

  const isEntrada = (transaction.type || '').toUpperCase() === 'ENTRADA'
  const title = isEntrada ? 'SUPRIMENTO / ENTRADA' : 'SANGRIA / RETIRADA'
  const sign = isEntrada ? '+' : '-'

  const formattedDate = new Date(transaction.createdAt || Date.now()).toLocaleString('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @page { margin: 0; size: ${paperWidth} auto; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; }
    body {
      width: ${maxWidth};
      max-width: ${maxWidth};
      margin: 0;
      padding: 4px 1mm 24px 0.5mm;
      font-size: ${baseFontSize};
      color: #000;
      background: #fff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-weight: 600;
      line-height: 1.25;
    }
    .header { text-align: center; border: 2px solid #000; padding: 4px; border-radius: 3px; margin-bottom: 6px; }
    .store-name { font-size: ${is58mm ? '12px' : '14px'}; font-weight: 900; }
    .title { font-size: ${titleFontSize}; font-weight: 900; text-transform: uppercase; margin-top: 2px; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    .divider-double { border-top: 2px solid #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; margin-bottom: 4px; }
    .highlight-box { border: 2px solid #000; padding: 6px; text-align: center; margin: 8px 0; }
    .highlight-label { font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .highlight-value { font-size: ${is58mm ? '18px' : '22px'}; font-weight: 900; }
    .obs-box { background: #eee; padding: 4px; border-radius: 2px; font-size: 11px; margin-top: 4px; }
    .signature-area { margin-top: 24px; text-align: center; }
    .sig-line { border-top: 1px solid #000; width: 85%; margin: 0 auto 4px auto; }
    .sig-text { font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .footer-credit { margin-top: 12px; text-align: center; font-size: 9px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div class="store-name">${escapeHtml(storeName)}</div>
    <div class="title">${escapeHtml(title)}</div>
  </div>

  <div class="row"><span>DATA / HORA:</span><strong>${formattedDate}</strong></div>
  <div class="row"><span>OPERADOR:</span><strong>${escapeHtml(operatorName || transaction.operatorName || 'Não informado')}</strong></div>
  <div class="row"><span>MOTIVO:</span><strong>${escapeHtml(transaction.reason || 'Outro')}</strong></div>

  ${transaction.description ? `
    <div class="obs-box">
      <strong>DETALHES:</strong> ${escapeHtml(transaction.description)}
    </div>
  ` : ''}

  <div class="divider-double"></div>

  <div class="highlight-box">
    <div class="highlight-label">VALOR DA OPERAÇÃO</div>
    <div class="highlight-value">${sign} ${formatCurrencyBRL(transaction.amount || 0)}</div>
  </div>

  ${currentCashBalance !== null && currentCashBalance !== undefined ? `
    <div class="row" style="font-size:12px; font-weight:800; margin-top:6px;">
      <span>SALDO FÍSICO ATUAL:</span>
      <span>${formatCurrencyBRL(currentCashBalance)}</span>
    </div>
  ` : ''}

  <div class="divider"></div>

  <div class="signature-area">
    <div class="sig-line"></div>
    <div class="sig-text">${escapeHtml(operatorName || transaction.operatorName || 'RESPONSÁVEL')}</div>
  </div>

  <div class="footer-credit">
    ALMEIDA ESTÚDIOS • CONTROLE DE CAIXA
  </div>
</body>
</html>
  `.trim()
}

function formatCashierCloseHTML({
  storeName = 'Delícias da Quiteira',
  paperWidth = '80mm',
  session = {},
  snapshot = {},
  operatorName = 'Operador',
}) {
  const is58mm = paperWidth === '58mm'
  const maxWidth = is58mm ? '45mm' : '65mm'
  const baseFontSize = is58mm ? '11px' : '13px'
  const titleFontSize = is58mm ? '16px' : '18px'

  const openDate = session.openedAt ? new Date(session.openedAt).toLocaleString('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }) : '-'

  const closeDate = new Date(session.closedAt || Date.now()).toLocaleString('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

  const initialAmount = Number(session.initialAmount || 0)

  // Calcular Inflows e Outflows das movimentações
  let calculatedInflows = 0
  let calculatedOutflows = 0
  if (Array.isArray(session.transactions)) {
    for (const t of session.transactions) {
      const tt = String(t.type || '').toLowerCase().trim()
      if (tt === 'entrada') calculatedInflows += Number(t.amount || 0)
      else if (tt === 'retirada') calculatedOutflows += Number(t.amount || 0)
    }
  }
  const totalInflows = Number(session.totalInflows ?? snapshot.inflows ?? snapshot.entradas ?? calculatedInflows)
  const totalOutflows = Number(session.totalOutflows ?? snapshot.outflows ?? snapshot.retiradas ?? calculatedOutflows)

  // Desdobramento de Pagamentos
  const pBreakdown = snapshot.finalizedPaymentBreakdown || snapshot.paymentBreakdown || {}
  const totalCashSales = Number(
    session.cashSales ??
    snapshot.cashSales ??
    snapshot.dinheiro ??
    pBreakdown.dinheiro?.total ??
    0
  )
  const totalPixSales = Number(
    session.pixSales ??
    snapshot.pixSales ??
    snapshot.pix ??
    pBreakdown.pix?.total ??
    0
  )
  const totalDebitSales = Number(
    session.debitSales ??
    pBreakdown.cartao_debito?.total ??
    0
  )
  const totalCreditSales = Number(
    session.creditSales ??
    pBreakdown.cartao_credito?.total ??
    0
  )
  const totalCardSales = Number(
    session.cardSales ??
    snapshot.cardSales ??
    snapshot.cartao ??
    (totalDebitSales + totalCreditSales)
  )
  const totalSales = Number(
    session.totalSales ??
    snapshot.finalizedTotal ??
    snapshot.total ??
    snapshot.totalSales ??
    (totalCashSales + totalPixSales + totalCardSales)
  )

  const totalExpectedCash = Number(
    session.expectedCash ??
    snapshot.expectedCash ??
    (initialAmount + totalCashSales + totalInflows - totalOutflows)
  )

  const finalAmount = session.finalAmount != null ? Number(session.finalAmount) : (snapshot.finalAmount != null ? Number(snapshot.finalAmount) : null)
  const cashDifference = finalAmount != null ? (finalAmount - totalExpectedCash) : null
  const totalChangeGiven = Number(session.totalChangeGiven ?? snapshot.totalChangeGiven ?? 0)
  const grossCashInflow = Number(session.grossCashInflow ?? snapshot.grossCashInflow ?? (totalCashSales + totalChangeGiven))

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @page { margin: 0; size: ${paperWidth} auto; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; }
    body {
      width: ${maxWidth};
      max-width: ${maxWidth};
      margin: 0;
      padding: 4px 1mm 24px 0.5mm;
      font-size: ${baseFontSize};
      color: #000;
      background: #fff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-weight: 600;
      line-height: 1.25;
    }
    .header { text-align: center; border: 2px solid #000; padding: 4px; border-radius: 3px; margin-bottom: 6px; }
    .store-name { font-size: ${is58mm ? '12px' : '14px'}; font-weight: 900; }
    .title { font-size: ${titleFontSize}; font-weight: 900; text-transform: uppercase; margin-top: 2px; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    .divider-double { border-top: 2px solid #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; margin-bottom: 4px; }
    .section-title { font-size: 11px; font-weight: 900; text-transform: uppercase; margin: 6px 0 3px 0; }
    .highlight-box { border: 2px solid #000; padding: 6px; text-align: center; margin: 8px 0; }
    .highlight-label { font-size: 11px; font-weight: 800; text-transform: uppercase; }
    .highlight-value { font-size: ${is58mm ? '18px' : '22px'}; font-weight: 900; }
    .signature-area { margin-top: 24px; text-align: center; }
    .sig-line { border-top: 1px solid #000; width: 85%; margin: 0 auto 4px auto; }
    .sig-text { font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .footer-credit { margin-top: 12px; text-align: center; font-size: 9px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div class="store-name">${escapeHtml(storeName)}</div>
    <div class="title">FECHAMENTO DE CAIXA</div>
  </div>

  <div class="row"><span>ABERTURA:</span><span>${openDate}</span></div>
  <div class="row"><span>FECHAMENTO:</span><span>${closeDate}</span></div>
  <div class="row"><span>OPERADOR:</span><strong>${escapeHtml(operatorName || session.operatorName || 'Não informado')}</strong></div>

  <div class="divider-double"></div>

  <div class="section-title">CONFERÊNCIA DE DINHEIRO EM GAVETA</div>
  <div class="row"><span>(+) Fundo Inicial:</span><span>${formatCurrencyBRL(initialAmount)}</span></div>
  <div class="row"><span>(+) Vendas Dinheiro (Líq.):</span><span>${formatCurrencyBRL(totalCashSales)}</span></div>
  ${totalChangeGiven > 0 ? `<div class="row" style="font-size:10px; color:#333;"><span>&nbsp;&nbsp;• Notas Recebidas:</span><span>${formatCurrencyBRL(grossCashInflow)}</span></div>` : ''}
  ${totalChangeGiven > 0 ? `<div class="row" style="font-size:10px; color:#333;"><span>&nbsp;&nbsp;• Troco Devolvido:</span><span>-${formatCurrencyBRL(totalChangeGiven)}</span></div>` : ''}
  <div class="row"><span>(+) Suprimentos / Entradas:</span><span>${formatCurrencyBRL(totalInflows)}</span></div>
  <div class="row"><span>(-) Sangrias / Retiradas:</span><span>${formatCurrencyBRL(totalOutflows)}</span></div>

  <div class="highlight-box">
    <div class="highlight-label">SALDO ESPERADO EM DINHEIRO</div>
    <div class="highlight-value">${formatCurrencyBRL(totalExpectedCash)}</div>
  </div>

  ${finalAmount != null ? `
  <div class="row"><span>CONFERÊNCIA FÍSICA:</span><strong>${formatCurrencyBRL(finalAmount)}</strong></div>
  <div class="row" style="font-weight:900;">
    <span>DIFERENÇA NO CAIXA:</span>
    <span>
      ${Math.abs(cashDifference) < 0.01 ? 'R$ 0,00 (EXATO)' : (cashDifference > 0 ? `+${formatCurrencyBRL(cashDifference)} (SOBRA)` : `${formatCurrencyBRL(cashDifference)} (FALTA)`)}
    </span>
  </div>
  ` : ''}

  ${session.notes ? `
  <div class="divider"></div>
  <div class="row" style="font-size:10px;"><span>OBS:</span><span>${escapeHtml(session.notes)}</span></div>
  ` : ''}

  <div class="divider"></div>

  <div class="section-title">FATURAMENTO TOTAL DO TURNO</div>
  <div class="row"><span>Dinheiro:</span><span>${formatCurrencyBRL(totalCashSales)}</span></div>
  <div class="row"><span>PIX:</span><span>${formatCurrencyBRL(totalPixSales)}</span></div>
  ${totalDebitSales > 0 ? `<div class="row"><span>Cartão Débito:</span><span>${formatCurrencyBRL(totalDebitSales)}</span></div>` : ''}
  ${totalCreditSales > 0 ? `<div class="row"><span>Cartão Crédito:</span><span>${formatCurrencyBRL(totalCreditSales)}</span></div>` : ''}
  ${totalDebitSales === 0 && totalCreditSales === 0 ? `<div class="row"><span>Cartões:</span><span>${formatCurrencyBRL(totalCardSales)}</span></div>` : ''}
  <div class="row" style="font-weight:900; font-size:${is58mm ? '12px' : '14px'}; border-top:1px dashed #000; padding-top:3px; margin-top:3px;">
    <span>TOTAL VENDAS:</span>
    <span>${formatCurrencyBRL(totalSales)}</span>
  </div>

  <div class="divider-double"></div>

  <div class="signature-area">
    <div class="sig-line"></div>
    <div class="sig-text">${escapeHtml(operatorName || session.operatorName || 'OPERADOR RESPONSÁVEL')}</div>
  </div>

  <div class="footer-credit">
    ALMEIDA ESTÚDIOS • FECHAMENTO DE CAIXA
  </div>
</body>
</html>
  `.trim()
}

module.exports = {
  formatReceiptHTML,
  formatComandaBillHTML,
  formatCashierOpenHTML,
  formatCashierTransactionHTML,
  formatCashierCloseHTML,
}

