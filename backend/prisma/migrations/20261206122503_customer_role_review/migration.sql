CREATE TABLE "CustomerRoleReview" (
 "id" TEXT NOT NULL,"customerId" TEXT NOT NULL,"reviewedByCustomerId" TEXT NOT NULL,
 "previousRole" "CustomerRole" NOT NULL,"newRole" "CustomerRole" NOT NULL,"reason" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CustomerRoleReview_pkey" PRIMARY KEY ("id"),CONSTRAINT "CustomerRoleReview_reason_check" CHECK (length(trim("reason"))>=5)
);
ALTER TABLE "CustomerRoleReview" ADD CONSTRAINT "CustomerRoleReview_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerRoleReview" ADD CONSTRAINT "CustomerRoleReview_reviewedByCustomerId_fkey" FOREIGN KEY ("reviewedByCustomerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CustomerRoleReview_customerId_createdAt_idx" ON "CustomerRoleReview"("customerId","createdAt");