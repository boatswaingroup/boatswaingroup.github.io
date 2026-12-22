CREATE TYPE public."VirtualAccountStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','CLOSED');
CREATE TYPE public."WalletFundingStatus" AS ENUM ('RECEIVED','SETTLED','REJECTED','REVERSED');
ALTER TABLE public."LedgerEntry" ALTER COLUMN "reservationId" DROP NOT NULL;
ALTER TABLE public."LedgerEntry" ADD COLUMN "walletFundingId" text;
CREATE TABLE public."VirtualAccount" (
 "id" text PRIMARY KEY,"customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "provider" text NOT NULL,"providerAccountRef" text NOT NULL,"accountName" text NOT NULL,"bankName" text NOT NULL,
 "accountNumber" text NOT NULL,"currency" text NOT NULL DEFAULT 'NGN',"status" public."VirtualAccountStatus" NOT NULL DEFAULT 'PENDING',
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" timestamp(3) NOT NULL
);
CREATE TABLE public."WalletFunding" (
 "id" text PRIMARY KEY,"customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "virtualAccountId" text NOT NULL REFERENCES public."VirtualAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "provider" text NOT NULL,"providerTransactionId" text NOT NULL,"amountKobo" bigint NOT NULL CHECK ("amountKobo">0),
 "currency" text NOT NULL DEFAULT 'NGN',"status" public."WalletFundingStatus" NOT NULL DEFAULT 'RECEIVED',
 "settledAt" timestamp(3),"createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE public."LedgerEntry" ADD CONSTRAINT "LedgerEntry_walletFundingId_fkey" FOREIGN KEY ("walletFundingId") REFERENCES public."WalletFunding"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "LedgerEntry_walletFundingId_key" ON public."LedgerEntry"("walletFundingId");
CREATE UNIQUE INDEX "VirtualAccount_provider_providerAccountRef_key" ON public."VirtualAccount"("provider","providerAccountRef");
CREATE UNIQUE INDEX "VirtualAccount_provider_accountNumber_key" ON public."VirtualAccount"("provider","accountNumber");
CREATE INDEX "VirtualAccount_customerId_status_idx" ON public."VirtualAccount"("customerId","status");
CREATE UNIQUE INDEX "WalletFunding_provider_providerTransactionId_key" ON public."WalletFunding"("provider","providerTransactionId");
CREATE INDEX "WalletFunding_customerId_createdAt_idx" ON public."WalletFunding"("customerId","createdAt");
CREATE INDEX "WalletFunding_virtualAccountId_status_idx" ON public."WalletFunding"("virtualAccountId","status");
ALTER TABLE public."VirtualAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WalletFunding" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customers can read own virtual accounts" ON public."VirtualAccount" FOR SELECT TO authenticated USING ("customerId"=private.current_boatswain_customer_id());
CREATE POLICY "Customers can read own wallet funding" ON public."WalletFunding" FOR SELECT TO authenticated USING ("customerId"=private.current_boatswain_customer_id());
GRANT SELECT ON public."VirtualAccount",public."WalletFunding" TO authenticated;