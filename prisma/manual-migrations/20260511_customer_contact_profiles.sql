CREATE TABLE IF NOT EXISTS "customer_contact_profiles" (
  "id" TEXT NOT NULL,
  "phoneKey" TEXT NOT NULL,
  "notes" TEXT,
  "displayNameOverride" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_contact_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_contact_profiles_phoneKey_key"
  ON "customer_contact_profiles"("phoneKey");