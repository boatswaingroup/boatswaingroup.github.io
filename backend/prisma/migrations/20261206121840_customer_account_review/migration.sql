CREATE TABLE "CustomerAccountReview" (
 "id" TEXT NOT NULL,"customerId" TEXT NOT NULL,"reviewedByCustomerId" TEXT NOT NULL,
 "previousStatus" "CustomerAccountStatus" NOT NULL,"newStatus" "CustomerAccountStatus" NOT NULL,
 "reason" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CustomerAccountReview_pkey" PRIMARY KEY ("id"),CONSTRAINT "CustomerAccountReview_reason_check" CHECK (length(trim("reason"))>=5)
);
ALTER TABLE "CustomerAccountReview" ADD CONSTRAINT "CustomerAccountReview_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerAccountReview" ADD CONSTRAINT "CustomerAccountReview_reviewedByCustomerId_fkey" FOREIGN KEY ("reviewedByCustomerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CustomerAccountReview_customerId_createdAt_idx" ON "CustomerAccountReview"("customerId","createdAt");
CREATE INDEX "CustomerAccountReview_reviewedByCustomerId_createdAt_idx" ON "CustomerAccountReview"("reviewedByCustomerId","createdAt");