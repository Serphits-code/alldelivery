ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'pronto_retirada';

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "readyForPickupAt" timestamp(3) without time zone;

UPDATE "orders"
SET
  status = 'pronto_retirada',
  "readyForPickupAt" = COALESCE("readyForPickupAt", "deliveredAt", "sentAt", "preparedAt", "updatedAt", "createdAt"),
  "sentAt" = NULL,
  "deliveredAt" = NULL,
  "driverId" = NULL
WHERE type = 'retirada'
  AND status IN ('em_rota', 'entregue');