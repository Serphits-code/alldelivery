CREATE TABLE IF NOT EXISTS "customer_push_subscriptions" (
  "id" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_push_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "customer_push_subscriptions_customerPhone_idx"
  ON "customer_push_subscriptions"("customerPhone");

CREATE UNIQUE INDEX IF NOT EXISTS "customer_push_subscriptions_customerPhone_endpoint_key"
  ON "customer_push_subscriptions"("customerPhone", "endpoint");

CREATE TABLE IF NOT EXISTS "driver_active_routes" (
  "id" TEXT NOT NULL,
  "driverId" TEXT NOT NULL,
  "orderedIds" JSONB NOT NULL,
  "steps" JSONB NOT NULL,
  "routeGeometry" JSONB,
  "depotLocation" JSONB,
  "summary" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "driver_active_routes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "driver_active_routes_driverId_key"
  ON "driver_active_routes"("driverId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'driver_active_routes_driverId_fkey'
  ) THEN
    ALTER TABLE "driver_active_routes"
      ADD CONSTRAINT "driver_active_routes_driverId_fkey"
      FOREIGN KEY ("driverId") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
