-- A provider transaction must never settle more than one payment intent.
-- Fail closed if historical data already violates this invariant; do not silently
-- delete or rewrite financial records during a schema migration.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "PaymentIntent"
    WHERE "providerTransactionId" IS NOT NULL
    GROUP BY "provider", "providerTransactionId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate provider transaction identities exist; reconcile payment intents before applying this migration';
  END IF;
END $$;

CREATE UNIQUE INDEX "PaymentIntent_provider_providerTransactionId_key"
  ON "PaymentIntent"("provider", "providerTransactionId");
