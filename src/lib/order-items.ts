import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getAvailableFlavors } from '@/lib/product-availability'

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

    let itemPrice = basePrice
    const extras: Prisma.OrderItemExtraCreateWithoutOrderItemInput[] = []

    for (const selectedExtra of item.extras || []) {
      const extra = await prisma.extra.findUnique({ where: { id: selectedExtra.extraId } })
      if (!extra) continue

      const extraQuantity = selectedExtra.quantity || 1
      itemPrice += extra.price * extraQuantity
      extras.push({
        extra: { connect: { id: extra.id } },
        quantity: extraQuantity,
        price: extra.price,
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

    const itemTotal = itemPrice * item.quantity
    subtotal += itemTotal

    orderItems.push({
      product: { connect: { id: product.id } },
      quantity: item.quantity,
      unitPrice: basePrice,
      totalPrice: itemTotal,
      observations: item.observations || '',
      flavors: selectedFlavors.length ? JSON.stringify(selectedFlavors) : null,
      ingredientsSnapshot: JSON.stringify(product.ingredients.map((entry) => entry.ingredient.name)),
      extras: { create: extras },
      complements: complementCreates.length ? { create: complementCreates } : undefined,
    })
  }

  return { subtotal, orderItems }
}