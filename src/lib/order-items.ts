import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getAvailableFlavors } from '@/lib/product-availability'
import { roundMoney } from '@/lib/utils'

interface IncomingOrderItemExtra {
  extraId: string
  quantity?: number | null
}

interface IncomingOrderItem {
  productId: string
  quantity: number
  observations?: string | null
  flavors?: string[] | null
  extras?: IncomingOrderItemExtra[] | null
  complements?: string[] | null
}

type PreparedOrderItemsResult =
  | { subtotal: number; orderItems: Prisma.OrderItemCreateWithoutOrderInput[] }
  | { error: string }

interface SnapshotOrderItemExtra {
  extraId?: string | null
  id?: string | null
  name?: string | null
  nameSnapshot?: string | null
  price?: number | string | null
  priceSnapshot?: number | string | null
  quantity?: number | string | null
}

interface SnapshotOrderItem {
  productId?: string | null
  product?: { id?: string | null } | null
  quantity?: number | string | null
  unitPrice?: number | string | null
  price?: number | string | null
  totalPrice?: number | string | null
  observations?: string | null
  flavors?: string[] | string | null
  extras?: SnapshotOrderItemExtra[] | null
  complements?: Array<string | { name?: string | null }> | null
  ingredientsSnapshot?: string | null
}

/**
 * Reconstrói os itens de um pedido já precificado localmente (Electron/garçom offline),
 * confiando no preço registrado no momento da venda em vez de recalcular pelo catálogo atual.
 * Garante que o total do cabeçalho do pedido sempre bata com a soma dos itens gravados.
 */
export async function buildOrderItemsFromSnapshot(
  items: SnapshotOrderItem[]
): Promise<{ subtotal: number; orderItems: Prisma.OrderItemCreateWithoutOrderInput[] }> {
  let subtotal = 0
  const orderItems: Prisma.OrderItemCreateWithoutOrderInput[] = []

  for (const item of items || []) {
    const productId = item.productId || item.product?.id
    if (!productId) continue

    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { ingredients: { select: { ingredient: { select: { name: true } } } } },
    })
    if (!product) continue

    const unitPrice = roundMoney(Number(item.unitPrice ?? item.price ?? product.price ?? 0))
    const itemQuantity = Math.max(1, parseInt(String(item.quantity || 1)))

    const extraCreates: Prisma.OrderItemExtraCreateWithoutOrderItemInput[] = []
    let extrasTotal = 0

    for (const selectedExtra of item.extras || []) {
      const extraId = selectedExtra.extraId || selectedExtra.id
      const extraQuantity = Math.max(1, parseInt(String(selectedExtra.quantity || 1)))
      const price = roundMoney(Number(selectedExtra.price ?? selectedExtra.priceSnapshot ?? 0))
      const name = selectedExtra.nameSnapshot || selectedExtra.name || null

      const extraRecord = extraId
        ? await prisma.extra.findUnique({ where: { id: extraId }, select: { id: true, name: true, price: true, costPrice: true } })
        : null

      if (extraRecord) {
        const finalPrice = price || extraRecord.price
        extraCreates.push({
          extra: { connect: { id: extraRecord.id } },
          quantity: extraQuantity,
          price: finalPrice,
          unitCost: extraRecord.costPrice ?? null,
          nameSnapshot: name || extraRecord.name,
        })
        extrasTotal = roundMoney(extrasTotal + finalPrice * extraQuantity)
      } else {
        // Adicional removido do catálogo: preserva o valor já cobrado sem criar vínculo relacional
        extrasTotal = roundMoney(extrasTotal + price * extraQuantity)
      }
    }

    const complementCreates: Prisma.OrderItemComplementCreateWithoutOrderItemInput[] = []
    for (const raw of item.complements || []) {
      const name = typeof raw === 'string' ? raw : raw?.name
      if (!name) continue
      const complement = await prisma.complement.findFirst({ where: { name } })
      if (complement) {
        complementCreates.push({ complement: { connect: { id: complement.id } } })
      }
    }

    let flavorsStr: string | null = null
    if (item.flavors) {
      flavorsStr = typeof item.flavors === 'string' ? item.flavors : JSON.stringify(item.flavors)
    }

    const computedItemTotal = roundMoney((unitPrice + extrasTotal) * itemQuantity)
    const itemTotal = item.totalPrice != null && Number(item.totalPrice) > 0
      ? roundMoney(Number(item.totalPrice))
      : computedItemTotal

    subtotal = roundMoney(subtotal + itemTotal)

    orderItems.push({
      product: { connect: { id: product.id } },
      quantity: itemQuantity,
      unitPrice,
      totalPrice: itemTotal,
      unitCost: product.costPrice ?? null,
      observations: item.observations || '',
      flavors: flavorsStr,
      ingredientsSnapshot: item.ingredientsSnapshot || JSON.stringify(product.ingredients.map((entry) => entry.ingredient.name)),
      extras: extraCreates.length ? { create: extraCreates } : undefined,
      complements: complementCreates.length ? { create: complementCreates } : undefined,
    })
  }

  return { subtotal: roundMoney(subtotal), orderItems }
}

export async function prepareOrderItems(items: IncomingOrderItem[]): Promise<PreparedOrderItemsResult> {
  let subtotal = 0
  const orderItems: Prisma.OrderItemCreateWithoutOrderInput[] = []

  for (const item of items) {
    const product = await prisma.product.findUnique({
      where: { id: item.productId },
      include: {
        flavors: true,
        ingredients: {
          select: {
            ingredient: {
              select: { name: true },
            },
          },
        },
      },
    })

    if (!product || !product.active) {
      return { error: 'Produto indisponível no momento' }
    }

    const availableFlavors = getAvailableFlavors(product.flavors)
    if (product.type === 'variavel' && product.flavors.length > 0 && availableFlavors.length === 0) {
      return { error: `${product.name} está esgotado no momento` }
    }

    const selectedFlavors = Array.isArray(item.flavors) ? item.flavors : []
    let basePrice = product.price

    if (product.type === 'variavel' && selectedFlavors.length > 0 && product.flavors.length > 0) {
      const selectedFlavorMatches = availableFlavors.filter((flavor) => selectedFlavors.includes(flavor.name))
      if (selectedFlavorMatches.length !== selectedFlavors.length) {
        return { error: 'Um ou mais sabores selecionados estão indisponíveis' }
      }

      const selectedFlavorPrices = selectedFlavorMatches
        .filter((flavor) => flavor.price != null)
        .map((flavor) => flavor.price as number)

      if (selectedFlavorPrices.length > 0) {
        basePrice = Math.max(...selectedFlavorPrices)
      }
    }

    let itemPrice = roundMoney(basePrice)
    const extras: Prisma.OrderItemExtraCreateWithoutOrderItemInput[] = []

    for (const selectedExtra of item.extras || []) {
      const extraQuantity = parseInt(String(selectedExtra.quantity || 1))
      if (!Number.isFinite(extraQuantity) || extraQuantity <= 0) continue

      const extra = await prisma.extra.findFirst({
        where: { id: selectedExtra.extraId, active: true },
      })
      if (!extra) continue

      itemPrice = roundMoney(itemPrice + (extra.price * extraQuantity))
      extras.push({
        extra: { connect: { id: extra.id } },
        quantity: extraQuantity,
        price: extra.price,
        unitCost: extra.costPrice ?? null,
        nameSnapshot: extra.name,
      })
    }

    const complementCreates: Prisma.OrderItemComplementCreateWithoutOrderItemInput[] = []
    for (const name of item.complements || []) {
      const complement = await prisma.complement.findFirst({ where: { name, active: true } })
      if (!complement) {
        return { error: `Complemento indisponível: ${name}` }
      }

      complementCreates.push({ complement: { connect: { id: complement.id } } })
    }

    const itemQuantity = Math.max(1, parseInt(String(item.quantity || 1)))
    const itemTotal = roundMoney(itemPrice * itemQuantity)
    subtotal = roundMoney(subtotal + itemTotal)

    orderItems.push({
      product: { connect: { id: product.id } },
      quantity: itemQuantity,
      unitPrice: roundMoney(basePrice),
      totalPrice: itemTotal,
      unitCost: product.costPrice ?? null,
      observations: item.observations || '',
      flavors: selectedFlavors.length ? JSON.stringify(selectedFlavors) : null,
      ingredientsSnapshot: JSON.stringify(product.ingredients.map((entry) => entry.ingredient.name)),
      extras: { create: extras },
      complements: complementCreates.length ? { create: complementCreates } : undefined,
    })
  }

  return { subtotal: roundMoney(subtotal), orderItems }
}