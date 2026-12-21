CREATE OR REPLACE FUNCTION public.settle_verified_wallet_funding(p_funding_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_funding public."WalletFunding"%ROWTYPE; v_account public."VirtualAccount"%ROWTYPE; v_entry public."LedgerEntry"%ROWTYPE;
BEGIN
 SELECT * INTO v_funding FROM public."WalletFunding" WHERE "id"=p_funding_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wallet funding record not found' USING ERRCODE='P0002'; END IF;
 IF v_funding."status"='SETTLED' THEN
  SELECT * INTO v_entry FROM public."LedgerEntry" WHERE "walletFundingId"=v_funding."id";
  IF NOT FOUND THEN RAISE EXCEPTION 'Settled funding is missing its ledger entry'; END IF;
  RETURN jsonb_build_object('id',v_entry."id",'amountKobo',v_entry."amountKobo"::text,'reference',v_entry."reference",'createdAt',v_entry."createdAt",'alreadySettled',true);
 END IF;
 IF v_funding."status"<>'RECEIVED' THEN RAISE EXCEPTION 'Wallet funding is not eligible for settlement'; END IF;
 SELECT * INTO v_account FROM public."VirtualAccount" WHERE "id"=v_funding."virtualAccountId" FOR UPDATE;
 IF NOT FOUND OR v_account."customerId"<>v_funding."customerId" THEN RAISE EXCEPTION 'Funding customer does not own the receiving virtual account'; END IF;
 IF v_account."status"<>'ACTIVE' OR v_account."currency"<>'NGN' OR v_funding."currency"<>'NGN' OR v_funding."amountKobo"<=0 THEN
  RAISE EXCEPTION 'Funding does not satisfy the active NGN account settlement rules';
 END IF;
 UPDATE public."WalletFunding" SET "status"='SETTLED',"settledAt"=now()::timestamp WHERE "id"=v_funding."id" AND "status"='RECEIVED';
 INSERT INTO public."LedgerEntry" ("id","customerId","reservationId","paymentPlanId","paymentId","walletFundingId","direction","entryType","amountKobo","currency","reference","description","createdAt")
 VALUES (gen_random_uuid()::text,v_funding."customerId",NULL,NULL,NULL,v_funding."id",'CREDIT','WALLET_FUNDING',v_funding."amountKobo",v_funding."currency",
 'wallet-funding:'||v_funding."provider"||':'||v_funding."providerTransactionId"','Verified bank transfer wallet funding',now()::timestamp)
 RETURNING * INTO v_entry;
 RETURN jsonb_build_object('id',v_entry."id",'amountKobo',v_entry."amountKobo"::text,'reference',v_entry."reference",'createdAt',v_entry."createdAt",'alreadySettled',false);
END;
$$;
REVOKE ALL ON FUNCTION public.settle_verified_wallet_funding(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_verified_wallet_funding(text) TO service_role;