CREATE TYPE "CustomerAccountStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','REJECTED');
ALTER TABLE "Customer" ADD COLUMN "accountStatus" "CustomerAccountStatus" NOT NULL DEFAULT 'PENDING';
CREATE INDEX "Customer_accountStatus_createdAt_idx" ON "Customer"("accountStatus","createdAt");