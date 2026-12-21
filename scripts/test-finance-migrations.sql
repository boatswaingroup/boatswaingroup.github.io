\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE 'CREATE ROLE anon NOLOGIN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE 'CREATE ROLE authenticated NOLOGIN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN EXECUTE 'CREATE ROLE service_role NOLOGIN BYPASSRLS'; END IF;
END $$;

CREATE SCHEMA private;
CREATE FUNCTION private.current_boatswain_customer_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$ SELECT NULL::text $$;

CREATE TABLE public."Customer" (
  "id" text PRIMARY KEY,
  "fullName" text,
  "email" text,
  "phone" text,
  "role" text NOT NULL DEFAULT 'CUSTOMER',
  "accountStatus" text NOT NULL DEFAULT 'PENDING',
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE public."LedgerEntry" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL,
  "reservationId" text,
  "paymentPlanId" text,
  "paymentId" text,
  "direction" text NOT NULL,
  "entryType" text NOT NULL,
  "amountKobo" bigint NOT NULL,
  "currency" text NOT NULL DEFAULT 'NGN',
  "reference" text NOT NULL,
  "description" text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

\i supabase/migrations/20261206121110_boatswain_virtual_accounts_wallet_funding.sql
\i supabase/migrations/20261206121116_boatswain_verified_wallet_settlement.sql
\i supabase/migrations/20261221120000_boatswain_full_ledger_wallet_balance.sql
\i supabase/migrations/20261221130000_boatswain_finance_funding_reviews.sql

INSERT INTO public."Customer" ("id","fullName","email","phone","role","accountStatus")
VALUES ('customer-finance-test','Test Customer','finance-test@example.invalid','0000000000','CUSTOMER','ACTIVE');
INSERT INTO public."VirtualAccount"
  ("id","customerId","provider","providerAccountRef","accountName","bankName","accountNumber","currency","status","updatedAt")
VALUES ('virtual-account-test','customer-finance-test','test-provider','provider-account-test','TEST CUSTOMER','Test Bank','0000000000','NGN','ACTIVE',now());
INSERT INTO public."WalletFunding"
  ("id","customerId","virtualAccountId","provider","providerTransactionId","amountKobo","currency","status")
VALUES
  ('funding-settle-test','customer-finance-test','virtual-account-test','test-provider','provider-tx-settle-test',10000,'NGN','RECEIVED'),
  ('funding-review-test','customer-finance-test','virtual-account-test','test-provider','provider-tx-review-test',25000,'NGN','RECEIVED');

DO $$
DECLARE first_result jsonb; repeat_result jsonb; balance text;
BEGIN
  first_result := public.settle_verified_wallet_funding('funding-settle-test');
  repeat_result := public.settle_verified_wallet_funding('funding-settle-test');
  IF first_result->>'alreadySettled' <> 'false' OR repeat_result->>'alreadySettled' <> 'true' THEN
    RAISE EXCEPTION 'Wallet settlement must be idempotent';
  END IF;
  IF (SELECT COUNT(*) FROM public."LedgerEntry" WHERE "walletFundingId"='funding-settle-test') <> 1 THEN
    RAISE EXCEPTION 'Wallet settlement must create exactly one ledger entry';
  END IF;
  balance := public.get_customer_wallet_balance('customer-finance-test');
  IF balance <> '10000' THEN RAISE EXCEPTION 'Unexpected settled wallet balance: %', balance; END IF;
END $$;

INSERT INTO public."LedgerEntry"
  ("id","customerId","reservationId","paymentPlanId","paymentId","direction","entryType","amountKobo","currency","reference","description")
VALUES
  ('debit-test','customer-finance-test',NULL,NULL,NULL,'DEBIT','TEST_DEBIT',2500,'NGN','test-debit','Test debit');

DO $$
DECLARE summary jsonb; balance text;
BEGIN
  summary := public.get_finance_funding_summary();
  IF summary->>'totalRecords' <> '2' OR summary->>'receivedCount' <> '1' OR summary->>'settledCount' <> '1' THEN
    RAISE EXCEPTION 'Unexpected finance funding summary: %', summary;
  END IF;
  IF summary->>'receivedAmountKobo' <> '25000' OR summary->>'settledAmountKobo' <> '10000' THEN
    RAISE EXCEPTION 'Finance summary amounts are incorrect: %', summary;
  END IF;
  balance := public.get_customer_wallet_balance('customer-finance-test');
  IF balance <> '7500' THEN RAISE EXCEPTION 'Wallet balance must aggregate credits and debits: %', balance; END IF;
END $$;

INSERT INTO public."FinanceFundingReview"
  ("id","walletFundingId","reviewedByCustomerId","disposition","reason","externalReference")
VALUES ('review-test','funding-review-test','customer-finance-test','MATCHED','Statement reference checked','bank-ref-test');

DO $$
DECLARE before_count integer; after_count integer; event_reason text;
BEGIN
  SELECT COUNT(*) INTO before_count FROM public."LedgerEntry" WHERE "customerId"='customer-finance-test';
  BEGIN
    UPDATE public."FinanceFundingReview" SET "reason"='changed review reason' WHERE "id"='review-test';
    RAISE EXCEPTION 'Finance review update unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Finance funding review events are immutable%' THEN RAISE; END IF;
  END;
  BEGIN
    DELETE FROM public."FinanceFundingReview" WHERE "id"='review-test';
    RAISE EXCEPTION 'Finance review delete unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Finance funding review events are immutable%' THEN RAISE; END IF;
  END;
  SELECT COUNT(*) INTO after_count FROM public."LedgerEntry" WHERE "customerId"='customer-finance-test';
  SELECT "reason" INTO event_reason FROM public."FinanceFundingReview" WHERE "id"='review-test';
  IF before_count <> after_count OR event_reason <> 'Statement reference checked' THEN
    RAISE EXCEPTION 'Finance review audit changed wallet ledger or was mutated';
  END IF;
  IF has_table_privilege('anon','public."FinanceFundingReview"','SELECT') OR has_table_privilege('authenticated','public."FinanceFundingReview"','INSERT') THEN
    RAISE EXCEPTION 'Browser roles must not access finance review records directly';
  END IF;
  IF has_function_privilege('anon','public.get_finance_funding_summary()','EXECUTE') OR NOT has_function_privilege('service_role','public.get_finance_funding_summary()','EXECUTE') THEN
    RAISE EXCEPTION 'Finance summary function privileges are incorrect';
  END IF;
END $$;

SELECT 'Finance migration integration checks passed' AS result;
