import type { OrderStatus, Prisma } from '@prisma/client'

export function getOrderStatusUpdateData(
  status: OrderStatus,
  previousStatus?: OrderStatus
): Prisma.OrderUncheckedUpdateInput {
  const now = new Date()
  const changed = previousStatus !== status
  const data: Prisma.OrderUncheckedUpdateInput = { status }

  if (status === 'novo') {
    data.preparedAt = null
    data.sentAt = null
    data.readyForPickupAt = null
    data.deliveredAt = null
    data.driverId = null
  }

  if (status === 'em_preparo') {
    if (changed) data.preparedAt = now
    data.sentAt = null
    data.readyForPickupAt = null
    data.deliveredAt = null
    data.driverId = null
  }

  if (status === 'em_rota') {
    if (changed) data.sentAt = now
    data.readyForPickupAt = null
    data.deliveredAt = null
  }

  if (status === 'pronto_retirada') {
    if (changed) data.readyForPickupAt = now
    data.sentAt = null
    data.deliveredAt = null
    data.driverId = null
    data.pixConfirmed = true
  }

  if (status === 'entregue') {
    if (changed || !data.deliveredAt) data.deliveredAt = now
    data.pixConfirmed = true
  }

  if (status === 'cancelado') {
    data.driverId = null
  }

  return data
}