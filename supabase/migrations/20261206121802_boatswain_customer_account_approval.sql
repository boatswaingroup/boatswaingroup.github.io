CREATE TYPE public."CustomerAccountStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','REJECTED');
ALTER TABLE public."Customer" ADD COLUMN "accountStatus" public."CustomerAccountStatus" NOT NULL DEFAULT 'PENDING';
GRANT SELECT ("accountStatus") ON public."Customer" TO authenticated;
CREATE INDEX "Customer_accountStatus_createdAt_idx" ON public."Customer"("accountStatus","createdAt");