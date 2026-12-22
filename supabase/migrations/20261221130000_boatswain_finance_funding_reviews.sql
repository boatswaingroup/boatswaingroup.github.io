-- Finance operations are review-only: they must never create wallet credits.
CREATE TYPE public."FinanceFundingReviewDisposition" AS ENUM ('MATCHED','INVESTIGATING','ESCALATED');

CREATE TABLE public."FinanceFundingReview" (
  "id" text PRIMARY KEY,
  "walletFundingId" text NOT NULL REFERENCES public."WalletFunding"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewedByCustomerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "disposition" public."FinanceFundingReviewDisposition" NOT NULL,
  "reason" text NOT NULL CHECK (char_length(btrim("reason")) BETWEEN 5 AND 1000),
  "externalReference" varchar(160),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "WalletFunding_createdAt_idx"
  ON public."WalletFunding"("createdAt" DESC);
CREATE INDEX "WalletFunding_status_createdAt_idx"
  ON public."WalletFunding"("status","createdAt" DESC);

CREATE INDEX "FinanceFundingReview_walletFundingId_createdAt_idx"
  ON public."FinanceFundingReview"("walletFundingId","createdAt" DESC);
CREATE INDEX "FinanceFundingReview_reviewedByCustomerId_createdAt_idx"
  ON public."FinanceFundingReview"("reviewedByCustomerId","createdAt" DESC);

ALTER TABLE public."FinanceFundingReview" ENABLE ROW LEVEL SECURITY;
-- No client-facing policies or grants: access is through the authenticated server API only.
REVOKE ALL ON public."FinanceFundingReview" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public."FinanceFundingReview" TO service_role;

CREATE OR REPLACE FUNCTION public.get_finance_funding_summary()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'totalRecords', COUNT(*)::text,
    'receivedCount', COUNT(*) FILTER (WHERE "status" = 'RECEIVED')::text,
    'settledCount', COUNT(*) FILTER (WHERE "status" = 'SETTLED')::text,
    'rejectedCount', COUNT(*) FILTER (WHERE "status" = 'REJECTED')::text,
    'reversedCount', COUNT(*) FILTER (WHERE "status" = 'REVERSED')::text,
    'receivedAmountKobo', COALESCE(SUM("amountKobo") FILTER (WHERE "status" = 'RECEIVED'), 0)::text,
    'settledAmountKobo', COALESCE(SUM("amountKobo") FILTER (WHERE "status" = 'SETTLED'), 0)::text
  )
  FROM public."WalletFunding";
$$;
REVOKE ALL ON FUNCTION public.get_finance_funding_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_finance_funding_summary() TO service_role;

-- Finance review events are append-only, even for the trusted API role.
CREATE OR REPLACE FUNCTION public.prevent_finance_funding_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Finance funding review events are immutable; append a new review event instead';
END;
$$;
CREATE TRIGGER "FinanceFundingReview_immutable"
BEFORE UPDATE OR DELETE ON public."FinanceFundingReview"
FOR EACH ROW EXECUTE FUNCTION public.prevent_finance_funding_review_mutation();

REVOKE ALL ON FUNCTION public.prevent_finance_funding_review_mutation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_finance_funding_review_mutation() TO service_role;
