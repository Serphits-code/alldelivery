CREATE TABLE IF NOT EXISTS "banners" (
  "id" TEXT NOT NULL,
  "title" TEXT,
  "desktopImage" TEXT,
  "mobileImage" TEXT,
  "productId" TEXT,
  "order" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "banners_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "banners_active_order_idx"
  ON "banners"("active", "order");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'banners_productId_fkey'
  ) THEN
    ALTER TABLE "banners"
      ADD CONSTRAINT "banners_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES "products"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
