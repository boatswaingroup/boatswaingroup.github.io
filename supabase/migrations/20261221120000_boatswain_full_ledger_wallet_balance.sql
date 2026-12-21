-- Keep customer wallet balances correct regardless of statement length.
-- The browser/API reads only recent entries; the balance is aggregated over the full ledger.
CREATE OR REPLACE FUNCTION public.get_customer_wallet_balance(p_customer_id text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    SUM(
      CASE
        WHEN "direction" = 'CREDIT' THEN "amountKobo"
        ELSE -"amountKobo"
      END
    ),
    0
  )::text
  FROM public."LedgerEntry"
  WHERE "customerId" = p_customer_id
    AND "currency" = 'NGN';
$$;

REVOKE ALL ON FUNCTION public.get_customer_wallet_balance(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_customer_wallet_balance(text) TO service_role;
