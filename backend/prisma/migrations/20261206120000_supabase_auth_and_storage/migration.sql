ALTER TABLE "Customer"
  ALTER COLUMN "passwordHash" DROP NOT NULL,
  ADD COLUMN "authUserId" UUID;
CREATE UNIQUE INDEX "Customer_authUserId_key" ON "Customer"("authUserId");
ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_authUserId_fkey"
  FOREIGN KEY ("authUserId") REFERENCES auth.users(id) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DesignAsset" ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "DesignAsset" ADD COLUMN "storagePath" TEXT;
CREATE UNIQUE INDEX "DesignAsset_storagePath_key" ON "DesignAsset"("storagePath");