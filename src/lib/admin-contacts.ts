export type ContactSort = 'recent' | 'frequent' | 'spent'

export interface ContactProfileRecord {
  phoneKey: string
  notes: string | null
  displayNameOverride: string | null
}

export interface ContactListOrderRecord {
  id: string
  status: string
  customerName: string
  customerPhone: string
  total: number
  createdAt: Date
  items: Array<{
    product: {
      category: {
        name: string
      } | null
    }
  }>
}

export interface ContactDetailOrderRecord {
  id: string
  orderNumber: number
  status: string
  type: string
  customerName: string
  customerPhone: string
  customerAddress: string | null
  addressNumber: string | null
  reference: string | null
  observations: string | null
  paymentMethod: string
  pixConfirmed: boolean
  changeFor: number | null
  subtotal: number
  deliveryFee: number
  total: number
  createdAt: Date
  preparedAt: Date | null
  sentAt: Date | null
  readyForPickupAt: Date | null
  deliveredAt: Date | null
  items: Array<{
    id: string
    quantity: number
    unitPrice: number
    totalPrice: number | null
    observations: string | null
    flavors: string | null
    product: {
      name: string
      category: {
        name: string
      } | null
    }
    extras: Array<{
      id: string
      quantity: number
      price: number
      nameSnapshot: string | null
      extra: {
        name: string
      }
    }>
    complements: Array<{
      id: string
      complement: {
        name: string
      }
    }>
  }>
}

export interface ContactListItem {
  phoneKey: string
  name: string
  phone: string
  totalOrders: number
  orderCount: number
  totalSpent: number
  lastOrderAt: string
  daysSinceLastOrder: number
  favoriteCategory: string | null
  favoriteCategoryOrderCount: number
  hasNotes: boolean
  notesPreview: string | null
}

export interface ContactAddress {
  address: string
  addressNumber: string | null
  reference: string | null
  type: string
  lastUsedAt: string
}

export interface ContactDetail {
  phoneKey: string
  name: string
  phone: string
  totalOrders: number
  orderCount: number
  canceledOrders: number
  totalSpent: number
  averageDeliveryMinutes: number | null
  favoriteCategory: string | null
  favoriteCategoryOrderCount: number
  notes: string | null
  displayNameOverride: string | null
  lastOrderAt: string
  addresses: ContactAddress[]
  orders: Array<{
    id: string
    orderNumber: number
    status: string
    type: string
    customerName: string
    customerPhone: string
    customerAddress: string | null
    addressNumber: string | null
    reference: string | null
    observations: string | null
    paymentMethod: string
    pixConfirmed: boolean
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    total: number
    createdAt: string
    preparedAt: string | null
    sentAt: string | null
    readyForPickupAt: string | null
    deliveredAt: string | null
    deliveryMinutes: number | null
    items: Array<{
      id: string
      quantity: number
      unitPrice: number
      totalPrice: number
      observations: string | null
      flavors: string[]
      productName: string
      categoryName: string | null
      extras: Array<{
        id: string
        quantity: number
        price: number
        name: string
      }>
      complements: Array<{
        id: string
        name: string
      }>
    }>
  }>
}

export interface ContactListFilters {
  query?: string
  sort?: ContactSort
  staleDays?: number | null
  hasNotes?: boolean
  page?: number
  pageSize?: number
}

interface ContactAccumulator {
  phoneKey: string
  name: string
  phone: string
  totalOrders: number
  orderCount: number
  totalSpent: number
  lastOrderAt: Date
  categoryCounts: Map<string, number>
  hasNotes: boolean
  notesPreview: string | null
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function normalizeContactPhoneKey(phone: string | null | undefined) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''

  let normalized = digits.replace(/^0+/, '')

  if (normalized.startsWith('55') && (normalized.length === 12 || normalized.length === 13)) {
    normalized = normalized.slice(2)
  }

  if (normalized.length > 11) {
    normalized = normalized.slice(-11)
  }

  if (normalized.length >= 10) return normalized
  if (normalized.length >= 8) return normalized.slice(-8)
  return normalized
}

export function getDaysSince(date: Date, now = new Date()) {
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / MS_PER_DAY))
}

export function minutesBetween(start?: Date | null, end?: Date | null) {
  if (!start || !end) return null
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000))
}

function parseJsonArray(value: string | null | undefined) {
  if (!value) return [] as string[]

  try {
    const parsed = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
  } catch {
    return []
  }
}

function pickDisplayName(currentName: string, nextName: string, isNewer: boolean) {
  const trimmed = nextName.trim()
  if (!trimmed) return currentName
  if (!currentName) return trimmed
  return isNewer ? trimmed : currentName
}

function getFavoriteCategory(categoryCounts: Map<string, number>) {
  let favoriteCategory: string | null = null
  let favoriteCategoryOrderCount = 0

  for (const [categoryName, count] of categoryCounts.entries()) {
    if (
      count > favoriteCategoryOrderCount ||
      (count === favoriteCategoryOrderCount && favoriteCategory && categoryName.localeCompare(favoriteCategory, 'pt-BR') < 0)
    ) {
      favoriteCategory = categoryName
      favoriteCategoryOrderCount = count
    }
    if (!favoriteCategory) {
      favoriteCategory = categoryName
      favoriteCategoryOrderCount = count
    }
  }

  return { favoriteCategory, favoriteCategoryOrderCount }
}

export function buildContactList(
  orders: ContactListOrderRecord[],
  profiles: ContactProfileRecord[],
  filters: ContactListFilters = {}
) {
  const profileMap = new Map(profiles.map((profile) => [profile.phoneKey, profile]))
  const contacts = new Map<string, ContactAccumulator>()
  const now = new Date()

  for (const order of orders) {
    const phoneKey = normalizeContactPhoneKey(order.customerPhone)
    if (!phoneKey) continue

    const profile = profileMap.get(phoneKey)
    const existing = contacts.get(phoneKey)

    if (!existing) {
      contacts.set(phoneKey, {
        phoneKey,
        name: profile?.displayNameOverride?.trim() || order.customerName.trim() || 'Cliente sem nome',
        phone: order.customerPhone,
        totalOrders: 1,
        orderCount: order.status === 'cancelado' ? 0 : 1,
        totalSpent: order.status === 'cancelado' ? 0 : order.total,
        lastOrderAt: order.createdAt,
        categoryCounts: new Map(),
        hasNotes: Boolean(profile?.notes?.trim()),
        notesPreview: profile?.notes?.trim() ? profile.notes.trim().slice(0, 120) : null,
      })
    } else {
      const isNewer = order.createdAt > existing.lastOrderAt
      existing.totalOrders += 1
      if (order.status !== 'cancelado') {
        existing.orderCount += 1
        existing.totalSpent += order.total
      }
      if (isNewer) {
        existing.lastOrderAt = order.createdAt
        existing.phone = order.customerPhone || existing.phone
      }
      existing.name = profile?.displayNameOverride?.trim() || pickDisplayName(existing.name, order.customerName, isNewer)
      existing.hasNotes = Boolean(profile?.notes?.trim())
      existing.notesPreview = profile?.notes?.trim() ? profile.notes.trim().slice(0, 120) : null
    }

    const contact = contacts.get(phoneKey)
    if (!contact) continue

    const categoriesInOrder = new Set<string>()
    for (const item of order.items) {
      const categoryName = item.product.category?.name?.trim()
      if (categoryName) categoriesInOrder.add(categoryName)
    }

    for (const categoryName of categoriesInOrder) {
      contact.categoryCounts.set(categoryName, (contact.categoryCounts.get(categoryName) || 0) + 1)
    }
  }

  let items = Array.from(contacts.values()).map<ContactListItem>((contact) => {
    const { favoriteCategory, favoriteCategoryOrderCount } = getFavoriteCategory(contact.categoryCounts)

    return {
      phoneKey: contact.phoneKey,
      name: contact.name,
      phone: contact.phone,
      totalOrders: contact.totalOrders,
      orderCount: contact.orderCount,
      totalSpent: contact.totalSpent,
      lastOrderAt: contact.lastOrderAt.toISOString(),
      daysSinceLastOrder: getDaysSince(contact.lastOrderAt, now),
      favoriteCategory,
      favoriteCategoryOrderCount,
      hasNotes: contact.hasNotes,
      notesPreview: contact.notesPreview,
    }
  })

  const query = filters.query?.trim().toLocaleLowerCase('pt-BR')
  if (query) {
    const queryDigits = query.replace(/\D/g, '')
    items = items.filter((item) => {
      const matchesName = item.name.toLocaleLowerCase('pt-BR').includes(query)
      const matchesPhone = queryDigits ? item.phone.replace(/\D/g, '').includes(queryDigits) : false
      const matchesPhoneKey = queryDigits ? item.phoneKey.includes(queryDigits) : false
      return matchesName || matchesPhone || matchesPhoneKey
    })
  }

  if (filters.hasNotes) {
    items = items.filter((item) => item.hasNotes)
  }

  if (filters.staleDays && filters.staleDays > 0) {
    items = items.filter((item) => item.daysSinceLastOrder >= filters.staleDays!)
  }

  const sort = filters.sort || 'recent'
  items.sort((left, right) => {
    if (sort === 'frequent') {
      return right.orderCount - left.orderCount || Date.parse(right.lastOrderAt) - Date.parse(left.lastOrderAt)
    }

    if (sort === 'spent') {
      return right.totalSpent - left.totalSpent || Date.parse(right.lastOrderAt) - Date.parse(left.lastOrderAt)
    }

    return Date.parse(right.lastOrderAt) - Date.parse(left.lastOrderAt)
  })

  const pageSize = Math.min(Math.max(filters.pageSize || 20, 1), 100)
  const requestedPage = Math.max(filters.page || 1, 1)
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(requestedPage, totalPages)
  const start = (page - 1) * pageSize

  return {
    items: items.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
  }
}

export function buildContactDetail(
  orders: ContactDetailOrderRecord[],
  profile?: ContactProfileRecord | null
): ContactDetail | null {
  if (orders.length === 0) return null

  const sortedOrders = [...orders].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
  const latestOrder = sortedOrders[0]
  const phoneKey = normalizeContactPhoneKey(latestOrder.customerPhone)
  const categoryCounts = new Map<string, number>()
  const addresses = new Map<string, ContactAddress>()
  const deliveryDurations: number[] = []
  let totalSpent = 0
  let orderCount = 0
  let canceledOrders = 0

  for (const order of sortedOrders) {
    if (order.status === 'cancelado') {
      canceledOrders += 1
    } else {
      orderCount += 1
      totalSpent += order.total
    }

    const orderCategories = new Set<string>()
    for (const item of order.items) {
      const categoryName = item.product.category?.name?.trim()
      if (categoryName) orderCategories.add(categoryName)
    }
    for (const categoryName of orderCategories) {
      categoryCounts.set(categoryName, (categoryCounts.get(categoryName) || 0) + 1)
    }

    const deliveryMinutes = order.status === 'entregue'
      ? minutesBetween(order.createdAt, order.deliveredAt)
      : null
    if (deliveryMinutes !== null) {
      deliveryDurations.push(deliveryMinutes)
    }

    const address = order.customerAddress?.trim()
    const addressNumber = order.addressNumber?.trim() || null
    const reference = order.reference?.trim() || null
    if (address) {
      const key = [address, addressNumber || '', reference || '', order.type].join('|')
      if (!addresses.has(key)) {
        addresses.set(key, {
          address,
          addressNumber,
          reference,
          type: order.type,
          lastUsedAt: order.createdAt.toISOString(),
        })
      }
    }
  }

  const { favoriteCategory, favoriteCategoryOrderCount } = getFavoriteCategory(categoryCounts)
  const averageDeliveryMinutes = deliveryDurations.length
    ? Math.round(deliveryDurations.reduce((sum, value) => sum + value, 0) / deliveryDurations.length)
    : null

  const name = profile?.displayNameOverride?.trim()
    || sortedOrders.find((order) => order.customerName.trim())?.customerName.trim()
    || 'Cliente sem nome'

  return {
    phoneKey,
    name,
    phone: latestOrder.customerPhone,
    totalOrders: sortedOrders.length,
    orderCount,
    canceledOrders,
    totalSpent,
    averageDeliveryMinutes,
    favoriteCategory,
    favoriteCategoryOrderCount,
    notes: profile?.notes?.trim() || null,
    displayNameOverride: profile?.displayNameOverride?.trim() || null,
    lastOrderAt: latestOrder.createdAt.toISOString(),
    addresses: Array.from(addresses.values()).sort((left, right) => Date.parse(right.lastUsedAt) - Date.parse(left.lastUsedAt)),
    orders: sortedOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      type: order.type,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerAddress: order.customerAddress,
      addressNumber: order.addressNumber,
      reference: order.reference,
      observations: order.observations,
      paymentMethod: order.paymentMethod,
      pixConfirmed: order.pixConfirmed,
      changeFor: order.changeFor,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      createdAt: order.createdAt.toISOString(),
      preparedAt: order.preparedAt?.toISOString() || null,
      sentAt: order.sentAt?.toISOString() || null,
      readyForPickupAt: order.readyForPickupAt?.toISOString() || null,
      deliveredAt: order.deliveredAt?.toISOString() || null,
      deliveryMinutes: order.status === 'entregue' ? minutesBetween(order.createdAt, order.deliveredAt) : null,
      items: order.items.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        totalPrice: item.totalPrice ?? item.unitPrice * item.quantity,
        observations: item.observations,
        flavors: parseJsonArray(item.flavors),
        productName: item.product.name,
        categoryName: item.product.category?.name || null,
        extras: item.extras.map((extra) => ({
          id: extra.id,
          quantity: extra.quantity,
          price: extra.price,
          name: extra.nameSnapshot?.trim() || extra.extra.name,
        })),
        complements: item.complements.map((complement) => ({
          id: complement.id,
          name: complement.complement.name,
        })),
      })),
    })),
  }
}