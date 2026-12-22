-- Farm trades are non-property wallet movements, so they do not belong to a plot reservation.
ALTER TABLE public."LedgerEntry" ALTER COLUMN "reservationId" DROP NOT NULL;

CREATE TABLE public."FarmCustomerHoldingMovement" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "tradeId" text NOT NULL,
  "quantityDelta" numeric(18,3) NOT NULL CHECK ("quantityDelta" <> 0),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "FarmCustomerHoldingMovement_owner_asset_idx"
  ON public."FarmCustomerHoldingMovement"("customerId","assetId","createdAt" DESC);
CREATE TABLE public."FarmCustomerTrade" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "side" text NOT NULL CHECK ("side" IN ('BUY','SELL')),
  "quantity" numeric(18,3) NOT NULL CHECK ("quantity" > 0),
  "unitPriceKobo" bigint NOT NULL CHECK ("unitPriceKobo" > 0),
  "totalKobo" bigint NOT NULL CHECK ("totalKobo" > 0),
  "quoteId" text NOT NULL REFERENCES public."FarmMarketQuote"("id") ON DELETE RESTRICT,
  "idempotencyKey" text NOT NULL UNIQUE,
  "inventoryMovementId" text NOT NULL UNIQUE REFERENCES public."FarmInventoryMovement"("id") ON DELETE RESTRICT,
  "ledgerEntryId" text NOT NULL UNIQUE REFERENCES public."LedgerEntry"("id") ON DELETE RESTRICT,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public."FarmCustomerHoldingMovement"
  ADD CONSTRAINT "FarmCustomerHoldingMovement_trade_fkey"
  FOREIGN KEY ("tradeId") REFERENCES public."FarmCustomerTrade"("id") DEFERRABLE INITIALLY DEFERRED;
CREATE VIEW public."FarmCustomerHoldingBalance" AS
SELECT h."customerId",h."assetId",a."code",a."displayName",a."unit",
       sum(h."quantityDelta")::numeric(18,3) AS "quantity"
FROM public."FarmCustomerHoldingMovement" h
JOIN public."FarmAsset" a ON a."id"=h."assetId"
GROUP BY h."customerId",h."assetId",a."code",a."displayName",a."unit"
HAVING sum(h."quantityDelta") > 0;

CREATE FUNCTION public.prevent_farm_trade_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Customer farm trades and ownership movements are immutable'; END;
$$;
CREATE TRIGGER "FarmCustomerTrade_immutable"
BEFORE UPDATE OR DELETE ON public."FarmCustomerTrade"
FOR EACH ROW EXECUTE FUNCTION public.prevent_farm_trade_mutation();
CREATE TRIGGER "FarmCustomerHoldingMovement_immutable"
BEFORE UPDATE OR DELETE ON public."FarmCustomerHoldingMovement"
FOR EACH ROW EXECUTE FUNCTION public.prevent_farm_trade_mutation();

CREATE FUNCTION public.execute_customer_farm_trade(
  p_customer_id text,
  p_asset_id text,
  p_side text,
  p_quantity numeric,
  p_idempotency_key text,
  p_quote_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_quote public."FarmMarketQuote"%ROWTYPE;
  v_asset public."FarmAsset"%ROWTYPE;
  v_trade_id text := gen_random_uuid()::text;
  v_movement_id text := gen_random_uuid()::text;
  v_ledger_id text := gen_random_uuid()::text;
  v_unit_price bigint;
  v_total numeric;
  v_balance numeric;
  v_wallet numeric;
  v_inventory_unit_cost bigint := 0;
  v_entry_type public."LedgerEntryType" := 'FARM_TRADE';
  v_direction public."LedgerDirection";
  v_inventory_type text;
  v_inventory_delta numeric(18,3);
  v_holding_delta numeric(18,3);
  v_trade public."FarmCustomerTrade"%ROWTYPE;
BEGIN
  IF p_customer_id IS NULL OR p_asset_id IS NULL OR p_quote_id IS NULL OR p_side IS NULL OR p_side NOT IN ('BUY','SELL')
     OR p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 1000000
     OR p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 12
     OR length(p_idempotency_key) > 120 THEN
    RAISE EXCEPTION 'A valid customer, asset, side, positive quantity and idempotency key are required';
  END IF;

  -- Serialize all wallet-changing trades for this customer and inventory changes for this asset.
  PERFORM pg_advisory_xact_lock(hashtextextended('farm-wallet:'||p_customer_id,0));
  SELECT * INTO v_asset FROM public."FarmAsset"
    WHERE "id"=p_asset_id AND "active"=true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Farm asset is not available'; END IF;

  SELECT * INTO v_trade FROM public."FarmCustomerTrade"
    WHERE "idempotencyKey"=trim(p_idempotency_key);
  IF FOUND THEN
    IF v_trade."customerId"<>p_customer_id OR v_trade."assetId"<>p_asset_id
       OR v_trade."side"<>p_side OR v_trade."quantity"<>p_quantity OR v_trade."quoteId"<>p_quote_id THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different trade';
    END IF;
    RETURN jsonb_build_object('tradeId',v_trade."id",'side',v_trade."side",
      'quantity',v_trade."quantity"::text,'unitPriceKobo',v_trade."unitPriceKobo"::text,
      'totalKobo',v_trade."totalKobo"::text,'alreadyProcessed',true);
  END IF;

  -- Only an explicitly approved, non-indicative, recent quote can execute a trade.
  IF p_quote_id IS NULL THEN
    SELECT * INTO v_quote FROM public."FarmMarketQuote"
      WHERE "assetId"=p_asset_id AND "currency"='NGN' AND "indicative"=false
        AND "observedAt" <= now() AND "observedAt" >= now()-interval '24 hours'
      ORDER BY "observedAt" DESC,"recordedAt" DESC LIMIT 1;
  ELSE
    SELECT * INTO v_quote FROM public."FarmMarketQuote"
      WHERE "id"=p_quote_id AND "assetId"=p_asset_id AND "currency"='NGN'
        AND "indicative"=false AND "observedAt"<=now()
        AND "observedAt">=now()-interval '24 hours';
  END IF;
  IF NOT FOUND OR v_quote."unitPriceKobo" <= 0 THEN
    RAISE EXCEPTION 'No approved executable NGN price is available for this livestock';
  END IF;
  v_unit_price := v_quote."unitPriceKobo";
  v_total := p_quantity * v_unit_price;
  IF v_total <= 0 OR v_total > 9000000000000000000 OR v_total <> trunc(v_total) THEN
    RAISE EXCEPTION 'Trade total exceeds the supported currency precision or limit';
  END IF;

  IF p_side='BUY' THEN
    SELECT COALESCE(sum("quantityDelta"),0) INTO v_balance
      FROM public."FarmInventoryMovement" WHERE "assetId"=p_asset_id;
    SELECT COALESCE("weightedAcquisitionCostKobo",0) INTO v_inventory_unit_cost
      FROM public."FarmInventoryBalance" WHERE "assetId"=p_asset_id;
    IF v_balance < p_quantity THEN
      RAISE EXCEPTION 'Insufficient saleable operational stock; available quantity is %',v_balance;
    END IF;
    SELECT COALESCE(sum(CASE WHEN "direction"='CREDIT' THEN "amountKobo" ELSE -"amountKobo" END),0)
      INTO v_wallet FROM public."LedgerEntry"
      WHERE "customerId"=p_customer_id AND "currency"='NGN';
    IF v_wallet < v_total THEN RAISE EXCEPTION 'Insufficient wallet balance for this farm purchase'; END IF;
    v_direction := 'DEBIT';
    v_inventory_type := 'SALE';
    v_inventory_delta := -p_quantity;
    v_holding_delta := p_quantity;
  ELSE
    SELECT COALESCE(sum("quantityDelta"),0) INTO v_balance
      FROM public."FarmCustomerHoldingMovement"
      WHERE "customerId"=p_customer_id AND "assetId"=p_asset_id;
    IF v_balance < p_quantity THEN
      RAISE EXCEPTION 'You do not own enough available livestock to sell; owned quantity is %',v_balance;
    END IF;
    v_direction := 'CREDIT';
    v_inventory_type := 'TRANSFER_IN';
    v_inventory_delta := p_quantity;
    v_holding_delta := -p_quantity;
  END IF;

  INSERT INTO public."FarmInventoryMovement"
    ("id","assetId","movementType","quantityDelta","unitCostKobo","reference","notes","recordedBy","createdAt")
  VALUES (v_movement_id,p_asset_id,v_inventory_type,v_inventory_delta,
    CASE WHEN p_side='BUY' THEN v_inventory_unit_cost ELSE v_unit_price END,
    'customer-farm-trade:'||v_trade_id,
    CASE WHEN p_side='BUY' THEN 'Customer purchase from saleable farm inventory' ELSE 'Customer livestock accepted back into farm inventory' END,
    p_customer_id,now());

  INSERT INTO public."LedgerEntry"
    ("id","customerId","reservationId","paymentPlanId","paymentId",
     "direction","entryType","amountKobo","currency","reference","description","createdAt")
  VALUES (v_ledger_id,p_customer_id,NULL,NULL,NULL,v_direction,v_entry_type,
    v_total::bigint,'NGN','farm-trade:'||v_trade_id,
    CASE WHEN p_side='BUY' THEN 'Farm livestock purchase' ELSE 'Verified farm livestock sale proceeds' END,now());

  INSERT INTO public."FarmCustomerTrade"
    ("id","customerId","assetId","side","quantity","unitPriceKobo","totalKobo","quoteId",
     "idempotencyKey","inventoryMovementId","ledgerEntryId","createdAt")
  VALUES (v_trade_id,p_customer_id,p_asset_id,p_side,p_quantity,v_unit_price,v_total::bigint,
    v_quote."id",trim(p_idempotency_key),v_movement_id,v_ledger_id,now());

  INSERT INTO public."FarmCustomerHoldingMovement"
    ("id","customerId","assetId","tradeId","quantityDelta","createdAt")
  VALUES (gen_random_uuid()::text,p_customer_id,p_asset_id,v_trade_id,v_holding_delta,now());

  RETURN jsonb_build_object('tradeId',v_trade_id,'side',p_side,'assetId',p_asset_id,
    'quantity',p_quantity::text,'unitPriceKobo',v_unit_price::text,'totalKobo',v_total::bigint::text,
    'currency','NGN','ledgerEntryId',v_ledger_id,'alreadyProcessed',false);
END;
$$;

ALTER TABLE public."FarmCustomerHoldingMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmCustomerTrade" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."FarmCustomerHoldingMovement",public."FarmCustomerTrade",
  public."FarmCustomerHoldingBalance" FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public."FarmCustomerHoldingBalance" TO service_role;
GRANT SELECT,INSERT ON public."FarmCustomerHoldingMovement",public."FarmCustomerTrade" TO service_role;
REVOKE ALL ON FUNCTION public.execute_customer_farm_trade(text,text,text,numeric,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.execute_customer_farm_trade(text,text,text,numeric,text,text) TO service_role;

-- Attach customer care plans to actual customer-owned livestock quantities.
ALTER TABLE public."FarmCarePlan"
  ADD COLUMN "customerId" text REFERENCES public."Customer"("id") ON DELETE RESTRICT;
CREATE INDEX "FarmCarePlan_customer_created_idx"
  ON public."FarmCarePlan"("customerId","createdAt" DESC);

CREATE FUNCTION public.create_customer_farm_care_plan(
  p_customer_id text,
  p_asset_id text,
  p_title text,
  p_start_date date,
  p_planned_quantity numeric,
  p_notes text,
  p_cost_items jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_owned numeric(18,3);
  v_plan jsonb;
  v_plan_id text;
BEGIN
  IF p_customer_id IS NULL OR p_asset_id IS NULL OR p_start_date IS NULL
     OR p_planned_quantity IS NULL OR p_planned_quantity <= 0 THEN
    RAISE EXCEPTION 'A customer, owned livestock asset, start date and positive quantity are required';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('farm-wallet:'||p_customer_id,0));
  IF NOT EXISTS (SELECT 1 FROM public."FarmAsset"
    WHERE "id"=p_asset_id AND "active"=true
      AND "category" IN ('LIVESTOCK','POULTRY','AQUACULTURE')) THEN
    RAISE EXCEPTION 'Customer care plans are available only for active livestock and aquaculture assets';
  END IF;
  SELECT COALESCE(sum("quantityDelta"),0) INTO v_owned
    FROM public."FarmCustomerHoldingMovement"
    WHERE "customerId"=p_customer_id AND "assetId"=p_asset_id;
  IF v_owned < p_planned_quantity THEN
    RAISE EXCEPTION 'Care plan quantity exceeds the livestock currently owned by this customer';
  END IF;
  v_plan := public.create_farm_care_plan(
    p_asset_id,p_title,p_start_date,4,p_planned_quantity,p_notes,p_customer_id,p_cost_items
  );
  v_plan_id := v_plan->>'id';
  UPDATE public."FarmCarePlan" SET "customerId"=p_customer_id WHERE "id"=v_plan_id;
  RETURN v_plan || jsonb_build_object('customerId',p_customer_id);
END;
$$;
REVOKE ALL ON FUNCTION public.create_customer_farm_care_plan(text,text,text,date,numeric,text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_farm_care_plan(text,text,text,date,numeric,text,jsonb)
  TO service_role;

-- Customer resales are requests until staff physically inspects and accepts the livestock.
-- Pending requests reserve part of the customer's available holding but never credit a wallet.
CREATE TABLE public."FarmCustomerSaleRequest" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "quantity" numeric(18,3) NOT NULL CHECK ("quantity">0),
  "quoteId" text NOT NULL REFERENCES public."FarmMarketQuote"("id") ON DELETE RESTRICT,
  "idempotencyKey" text NOT NULL UNIQUE,
  "status" text NOT NULL DEFAULT 'PENDING_INSPECTION'
    CHECK ("status" IN ('PENDING_INSPECTION','ACCEPTED','REJECTED','EXPIRED')),
  "reviewedBy" text,
  "reviewReason" text,
  "tradeId" text UNIQUE REFERENCES public."FarmCustomerTrade"("id") ON DELETE RESTRICT,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "reviewedAt" timestamptz
);
ALTER TABLE public."FarmCustomerSaleRequest" ENABLE ROW LEVEL SECURITY;
CREATE INDEX "FarmCustomerSaleRequest_status_created_idx"
  ON public."FarmCustomerSaleRequest"("status","createdAt" DESC);
CREATE INDEX "FarmCustomerSaleRequest_customer_asset_status_idx"
  ON public."FarmCustomerSaleRequest"("customerId","assetId","status");

CREATE FUNCTION public.request_customer_farm_sale(
  p_customer_id text,p_asset_id text,p_quantity numeric,p_idempotency_key text,p_quote_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_owned numeric(18,3);
  v_pending numeric(18,3);
  v_quote public."FarmMarketQuote"%ROWTYPE;
  v_request public."FarmCustomerSaleRequest"%ROWTYPE;
  v_id text := gen_random_uuid()::text;
BEGIN
  IF p_customer_id IS NULL OR p_asset_id IS NULL OR p_quote_id IS NULL OR p_quantity IS NULL OR p_quantity<=0
     OR p_quantity>1000000 OR p_idempotency_key IS NULL OR length(trim(p_idempotency_key))<12
     OR length(p_idempotency_key)>120 THEN
    RAISE EXCEPTION 'A customer, asset, positive sale quantity and idempotency key are required';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('farm-wallet:'||p_customer_id,0));
  SELECT * INTO v_request FROM public."FarmCustomerSaleRequest"
    WHERE "idempotencyKey"=trim(p_idempotency_key);
  IF FOUND THEN
    IF v_request."customerId"<>p_customer_id OR v_request."assetId"<>p_asset_id OR v_request."quantity"<>p_quantity OR v_request."quoteId"<>p_quote_id THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different sale request';
    END IF;
    RETURN jsonb_build_object('requestId',v_request."id",'status',v_request."status",
      'quantity',v_request."quantity"::text,'alreadyProcessed',true);
  END IF;
  SELECT COALESCE(sum("quantityDelta"),0) INTO v_owned
    FROM public."FarmCustomerHoldingMovement"
    WHERE "customerId"=p_customer_id AND "assetId"=p_asset_id;
  SELECT COALESCE(sum("quantity"),0) INTO v_pending
    FROM public."FarmCustomerSaleRequest"
    WHERE "customerId"=p_customer_id AND "assetId"=p_asset_id AND "status"='PENDING_INSPECTION'
      AND "createdAt">now()-interval '24 hours';
  IF v_owned-v_pending < p_quantity THEN
    RAISE EXCEPTION 'Sale request exceeds available customer-owned livestock after pending inspections';
  END IF;
  SELECT * INTO v_quote FROM public."FarmMarketQuote"
    WHERE "id"=p_quote_id AND "assetId"=p_asset_id AND "currency"='NGN'
      AND "indicative"=false AND "observedAt"<=now()
      AND "observedAt">=now()-interval '24 hours';
  IF NOT FOUND THEN RAISE EXCEPTION 'No approved executable NGN price is available for this livestock'; END IF;
  INSERT INTO public."FarmCustomerSaleRequest"
    ("id","customerId","assetId","quantity","quoteId","idempotencyKey","status","createdAt")
  VALUES (v_id,p_customer_id,p_asset_id,p_quantity,v_quote."id",trim(p_idempotency_key),'PENDING_INSPECTION',now())
  RETURNING * INTO v_request;
  RETURN jsonb_build_object('requestId',v_request."id",'status',v_request."status",
    'quantity',v_request."quantity"::text,'quoteUnitPriceKobo',v_quote."unitPriceKobo"::text,
    'message','Sale request submitted. Livestock must be physically inspected and accepted before wallet credit.');
END;
$$;

CREATE FUNCTION public.review_customer_farm_sale_request(
  p_request_id text,p_staff_id text,p_decision text,p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_request public."FarmCustomerSaleRequest"%ROWTYPE;
  v_trade jsonb;
  v_trade_id text;
BEGIN
  IF p_request_id IS NULL OR p_staff_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('ACCEPT','REJECT')
     OR length(trim(COALESCE(p_reason,'')))<5 OR length(p_reason)>1000 THEN
    RAISE EXCEPTION 'A valid request, staff reviewer, decision and review reason are required';
  END IF;
  SELECT * INTO v_request FROM public."FarmCustomerSaleRequest"
    WHERE "id"=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Farm sale request not found'; END IF;
  IF v_request."status"<>'PENDING_INSPECTION' THEN
    RAISE EXCEPTION 'Farm sale request has already been reviewed';
  END IF;
  IF p_decision='ACCEPT' AND (
    v_request."createdAt"<now()-interval '24 hours' OR NOT EXISTS (
      SELECT 1 FROM public."FarmMarketQuote"
      WHERE "id"=v_request."quoteId" AND "assetId"=v_request."assetId"
        AND "currency"='NGN' AND "indicative"=false
        AND "observedAt"<=now() AND "observedAt">=now()-interval '24 hours'
    )
  ) THEN
    UPDATE public."FarmCustomerSaleRequest" SET "status"='EXPIRED',
      "reviewedBy"=p_staff_id,"reviewReason"='Price or inspection request expired; customer must submit a new request',
      "reviewedAt"=now() WHERE "id"=v_request."id";
    RETURN jsonb_build_object('requestId',v_request."id",'status','EXPIRED','walletCredited',false);
  END IF;
  IF p_decision='REJECT' THEN
    UPDATE public."FarmCustomerSaleRequest" SET "status"='REJECTED',
      "reviewedBy"=p_staff_id,"reviewReason"=trim(p_reason),"reviewedAt"=now()
      WHERE "id"=v_request."id";
    RETURN jsonb_build_object('requestId',v_request."id",'status','REJECTED','walletCredited',false);
  END IF;
  v_trade := public.execute_customer_farm_trade(
    v_request."customerId",v_request."assetId",'SELL',v_request."quantity",
    'farm-sale-approval:'||v_request."id",v_request."quoteId"
  );
  v_trade_id := v_trade->>'tradeId';
  UPDATE public."FarmCustomerSaleRequest" SET "status"='ACCEPTED',
    "reviewedBy"=p_staff_id,"reviewReason"=trim(p_reason),"reviewedAt"=now(),"tradeId"=v_trade_id
    WHERE "id"=v_request."id";
  RETURN jsonb_build_object('requestId',v_request."id",'status','ACCEPTED',
    'walletCredited',true,'trade',v_trade);
END;
$$;

CREATE FUNCTION public.prevent_farm_sale_request_mutation()
RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Farm sale requests cannot be deleted'; END IF;
  IF OLD."status"<>'PENDING_INSPECTION' OR NEW."status" NOT IN ('ACCEPTED','REJECTED','EXPIRED')
     OR NEW."id"<>OLD."id" OR NEW."customerId"<>OLD."customerId"
     OR NEW."assetId"<>OLD."assetId" OR NEW."quantity"<>OLD."quantity"
     OR NEW."quoteId"<>OLD."quoteId" OR NEW."idempotencyKey"<>OLD."idempotencyKey"
     OR NEW."createdAt"<>OLD."createdAt" THEN
    RAISE EXCEPTION 'Only the controlled review workflow may decide a pending farm sale request';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER "FarmCustomerSaleRequest_guard"
BEFORE UPDATE OR DELETE ON public."FarmCustomerSaleRequest"
FOR EACH ROW EXECUTE FUNCTION public.prevent_farm_sale_request_mutation();

REVOKE ALL ON public."FarmCustomerSaleRequest" FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public."FarmCustomerSaleRequest" TO service_role;
REVOKE ALL ON FUNCTION public.request_customer_farm_sale(text,text,numeric,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.review_customer_farm_sale_request(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_customer_farm_sale(text,text,numeric,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.review_customer_farm_sale_request(text,text,text,text) TO service_role;
