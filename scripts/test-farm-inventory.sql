\set ON_ERROR_STOP on
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE TABLE public."Customer" ("id" text PRIMARY KEY);
INSERT INTO public."Customer" ("id") VALUES ('farm-test-customer');
CREATE TYPE public."LedgerDirection" AS ENUM ('CREDIT','DEBIT');
CREATE TYPE public."LedgerEntryType" AS ENUM ('DEPOSIT','INSTALLMENT','REFUND','ADJUSTMENT','WALLET_FUNDING');
CREATE TABLE public."LedgerEntry" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL REFERENCES public."Customer"("id"),
  "reservationId" text,
  "paymentPlanId" text,
  "paymentId" text,
  "walletFundingId" text,
  "direction" public."LedgerDirection" NOT NULL,
  "entryType" public."LedgerEntryType" NOT NULL,
  "amountKobo" bigint NOT NULL CHECK ("amountKobo">0),
  "currency" text NOT NULL DEFAULT 'NGN',
  "reference" text NOT NULL UNIQUE,
  "description" text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
\i supabase/migrations/20261221140000_boatswain_farm_inventory_ledger.sql
\i supabase/migrations/20261222123000_boatswain_farm_world_interactions.sql

INSERT INTO public."FarmOrder" ("id","orderNumber","customerId","status","supplierName")
VALUES ('farm-order-1','PO-2026-0001','farm-test-customer','RECEIVED','Verified supplier');
INSERT INTO public."FarmOrderLine" ("id","orderId","assetId","description","orderedQuantity","receivedQuantity","unitCostKobo")
VALUES
 ('farm-line-1','farm-order-1','farm-chicken','Initial batch',20,20,250000),
 ('farm-line-2','farm-order-1','farm-chicken','Additional batch',5,5,300000);
INSERT INTO public."FarmInventoryMovement"
 ("id","assetId","orderLineId","movementType","quantityDelta","unitCostKobo","reference")
VALUES
 ('farm-move-1','farm-chicken','farm-line-1','PURCHASE',20,250000,'farm-ref-1'),
 ('farm-move-2','farm-chicken','farm-line-2','PURCHASE',5,300000,'farm-ref-2'),
 ('farm-move-3','farm-chicken',NULL,'SALE',-2,260000,'farm-ref-3');

DO $$
DECLARE qty numeric; cost bigint;
BEGIN
  SELECT "onHandQuantity","weightedAcquisitionCostKobo" INTO qty,cost
  FROM public."FarmInventoryBalance" WHERE "code"='CHICKEN';
  IF qty <> 23 THEN RAISE EXCEPTION 'Incremental purchase/sale inventory is incorrect: %',qty; END IF;
  IF cost <> 260000 THEN RAISE EXCEPTION 'Acquisition cost must remain separate and weighted: %',cost; END IF;
  IF (SELECT count(*) FROM public."FarmOrderLine" WHERE "orderId"='farm-order-1') <> 2 THEN
    RAISE EXCEPTION 'Additional purchases must remain separate order lines';
  END IF;
  BEGIN
    INSERT INTO public."FarmInventoryMovement"
      ("id","assetId","movementType","quantityDelta","unitCostKobo","reference")
    VALUES ('farm-oversell','farm-chicken','SALE',-24,260000,'farm-ref-oversell');
    RAISE EXCEPTION 'Overselling inventory unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Farm movement would make stock negative%' THEN RAISE; END IF;
  END;
  IF has_table_privilege('anon','public."FarmInventoryMovement"','SELECT')
     OR has_table_privilege('authenticated','public."FarmOrder"','INSERT')
     OR NOT has_table_privilege('service_role','public."FarmInventoryMovement"','INSERT') THEN
    RAISE EXCEPTION 'Farm operational tables are exposed to browser roles or unavailable to service role';
  END IF;
  BEGIN
    UPDATE public."FarmInventoryMovement" SET "notes"='rewritten' WHERE "id"='farm-move-1';
    RAISE EXCEPTION 'Inventory movement update unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Farm inventory and market quote records are append-only%' THEN RAISE; END IF;
  END;
  BEGIN
    DELETE FROM public."FarmInventoryMovement" WHERE "id"='farm-move-1';
    RAISE EXCEPTION 'Inventory movement delete unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Farm inventory and market quote records are append-only%' THEN RAISE; END IF;
  END;
END $$;

INSERT INTO public."FarmMarketQuote"
 ("id","assetId","unitPriceKobo","sourceName","observedAt","indicative")
VALUES ('farm-quote-1','farm-chicken',400000,'Test market observation',now(),true);
DO $$
BEGIN
  BEGIN
    UPDATE public."FarmMarketQuote" SET "unitPriceKobo"=1 WHERE "id"='farm-quote-1';
    RAISE EXCEPTION 'Market quote update unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Farm inventory and market quote records are append-only%' THEN RAISE; END IF;
  END;
END $$;

INSERT INTO public."FarmCarePlan"
 ("id","assetId","title","startDate","months","plannedQuantity","monthlyCostKobo")
VALUES ('farm-care-1','farm-chicken','Four-month care plan',current_date,4,23,125000);
INSERT INTO public."FarmCareCost"
 ("id","planId","periodStart","description","quantity","unitCostKobo")
VALUES ('farm-care-cost-1','farm-care-1',current_date,'Feed allocation',23,125000);

INSERT INTO public."FarmWorldInteraction"
 ("id","customerId","animalReference","animalType","actionType","worldArea","details")
VALUES ('farm-world-test-1','farm-test-customer','cow-1','COW','FEED','LIVESTOCK','{"source":"estate-3d"}'::jsonb);
DO $farmworld$
BEGIN
  IF (SELECT count(*) FROM public."FarmWorldInteraction"
      WHERE "customerId"='farm-test-customer' AND "animalReference"='cow-1' AND "actionType"='FEED') <> 1 THEN
    RAISE EXCEPTION '3D farm-world interaction history was not persisted';
  END IF;
  IF has_table_privilege('anon','public."FarmWorldInteraction"','SELECT')
     OR has_table_privilege('authenticated','public."FarmWorldInteraction"','INSERT')
     OR NOT has_table_privilege('service_role','public."FarmWorldInteraction"','INSERT') THEN
    RAISE EXCEPTION 'Farm world interaction history is exposed to browser roles';
  END IF;
  BEGIN
    UPDATE public."FarmWorldInteraction" SET "actionType"='WATER' WHERE "id"='farm-world-test-1';
    RAISE EXCEPTION 'Farm world interaction history unexpectedly allowed mutation';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Farm world interaction history is append-only%' THEN RAISE; END IF;
  END;
END $farmworld$;


\i supabase/migrations/20261222180000_boatswain_farm_order_fulfilment.sql

-- Order creation and partial receiving update the append-only inventory ledger atomically.
DO $farm_order$
BEGIN
  PERFORM public.create_farm_order(
    'PO-2026-TEST-RECEIVE','farm-test-customer','Receiving test supplier','SUP-REF-01',
    'Order created by the migration regression test','farm-test-admin',
    '[{"assetId":"farm-cattle","description":"Test cattle batch","orderedQuantity":4,"unitCostKobo":12500000}]'::jsonb
  );
END $farm_order$;

DO $farm_receive$
DECLARE line_id text; qty numeric; order_status text;
BEGIN
  SELECT "status" INTO order_status FROM public."FarmOrder" WHERE "orderNumber"='PO-2026-TEST-RECEIVE';
  IF order_status <> 'PLACED' THEN RAISE EXCEPTION 'New farm order must be placed before receiving: %',order_status; END IF;
  SELECT "id" INTO line_id FROM public."FarmOrderLine"
  WHERE "orderId"=(SELECT "id" FROM public."FarmOrder" WHERE "orderNumber"='PO-2026-TEST-RECEIVE');
  PERFORM public.receive_farm_order_line(line_id,2,'receive-ref-001','farm-test-admin');
  SELECT "status" INTO order_status FROM public."FarmOrder" WHERE "orderNumber"='PO-2026-TEST-RECEIVE';
  IF order_status <> 'PARTIALLY_RECEIVED' THEN RAISE EXCEPTION 'Partial receipt status is incorrect: %',order_status; END IF;
  SELECT "onHandQuantity" INTO qty FROM public."FarmInventoryBalance" WHERE "code"='CATTLE';
  IF qty <> 2 THEN RAISE EXCEPTION 'Partial receipt did not update inventory balance: %',qty; END IF;
  PERFORM public.receive_farm_order_line(line_id,2,'receive-ref-002','farm-test-admin');
  SELECT "status" INTO order_status FROM public."FarmOrder" WHERE "orderNumber"='PO-2026-TEST-RECEIVE';
  IF order_status <> 'RECEIVED' THEN RAISE EXCEPTION 'Complete receipt status is incorrect: %',order_status; END IF;
  SELECT "onHandQuantity" INTO qty FROM public."FarmInventoryBalance" WHERE "code"='CATTLE';
  IF qty <> 4 THEN RAISE EXCEPTION 'Complete receipt did not update inventory balance: %',qty; END IF;
  BEGIN
    PERFORM public.receive_farm_order_line(line_id,1,'receive-ref-003','farm-test-admin');
    RAISE EXCEPTION 'Over-receiving an order line unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Received quantity exceeds the outstanding order quantity%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public."FarmInventoryMovement" WHERE "reference" IN ('receive-ref-001','receive-ref-002')) <> 2 THEN
    RAISE EXCEPTION 'Each receipt must create exactly one immutable stock movement';
  END IF;
END $farm_receive$;

\i supabase/migrations/20261222210000_boatswain_farm_care_plan_api.sql

DO $farm_care$
DECLARE plan jsonb; plan_id text; monthly_total bigint; cost_count integer;
BEGIN
  plan := public.create_farm_care_plan(
    'farm-cattle','Four-month cattle care schedule',current_date,4,4,
    'Feed, veterinary, labour and maintenance planning','farm-test-admin',
    '[{"description":"Feed","quantity":4,"unitCostKobo":150000},{"description":"Veterinary","quantity":4,"unitCostKobo":25000},{"description":"Labour and service","quantity":1,"unitCostKobo":50000}]'::jsonb
  );
  plan_id := plan->>'id';
  monthly_total := (plan->>'monthlyCostKobo')::bigint;
  IF monthly_total <> 750000 THEN RAISE EXCEPTION 'Monthly care budget is incorrect: %',monthly_total; END IF;
  SELECT count(*) INTO cost_count FROM public."FarmCareCost" WHERE "planId"=plan_id;
  IF cost_count <> 12 THEN RAISE EXCEPTION 'Four months x three itemized lines expected 12 planned costs, got %',cost_count; END IF;
  IF (SELECT count(DISTINCT "periodStart") FROM public."FarmCareCost" WHERE "planId"=plan_id) <> 4 THEN
    RAISE EXCEPTION 'Care costs must be scheduled across four distinct monthly periods';
  END IF;
  IF (SELECT count(*) FROM public."FarmCareCost" WHERE "planId"=plan_id AND "actualCostKobo" IS NOT NULL) <> 0 THEN
    RAISE EXCEPTION 'Planned costs must not be represented as actual service expenses';
  END IF;
  IF has_function_privilege('anon','public.create_farm_care_plan(text,text,date,integer,numeric,text,text,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.create_farm_care_plan(text,text,date,integer,numeric,text,text,jsonb)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.create_farm_care_plan(text,text,date,integer,numeric,text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Care plan RPC must only be executable by service role';
  END IF;
END $farm_care$;

SELECT 'Farm inventory and 3D world interaction integration checks passed' AS result;

\i supabase/migrations/20261222225000_boatswain_farm_trade_entry_type.sql
\i supabase/migrations/20261222230000_boatswain_customer_farm_trading.sql
\i supabase/migrations/20261223001000_boatswain_customer_farm_trade_asset_guard.sql

-- Customer buys debit the NGN wallet and reduce operational stock atomically.
INSERT INTO public."LedgerEntry"
 ("id","customerId","direction","entryType","amountKobo","currency","reference","description")
VALUES ('farm-wallet-opening','farm-test-customer','CREDIT','WALLET_FUNDING',1000000,'NGN','farm-wallet-opening','Verified test opening wallet credit');
INSERT INTO public."FarmMarketQuote"
 ("id","assetId","unitPriceKobo","currency","sourceName","sourceReference","observedAt","indicative")
VALUES ('farm-approved-chicken-quote','farm-chicken',10000,'NGN','Verified test source','TEST-SOURCE-001',now(),false);

DO $farm_trade_buy$
DECLARE result jsonb; qty numeric; wallet numeric; owned numeric;
BEGIN
  result := public.execute_customer_farm_trade(
    'farm-test-customer','farm-chicken','BUY',3,'farm-customer-buy-key-001','farm-approved-chicken-quote'
  );
  IF result->>'alreadyProcessed' <> 'false' THEN RAISE EXCEPTION 'First customer buy was not newly processed'; END IF;
  SELECT "onHandQuantity" INTO qty FROM public."FarmInventoryBalance" WHERE "code"='CHICKEN';
  IF qty <> 20 THEN RAISE EXCEPTION 'Customer purchase did not reduce operational stock: %',qty; END IF;
  SELECT "quantity" INTO owned FROM public."FarmCustomerHoldingBalance"
    WHERE "customerId"='farm-test-customer' AND "assetId"='farm-chicken';
  IF owned <> 3 THEN RAISE EXCEPTION 'Customer ownership was not recorded: %',owned; END IF;
  SELECT sum(CASE WHEN "direction"='CREDIT' THEN "amountKobo" ELSE -"amountKobo" END)
    INTO wallet FROM public."LedgerEntry" WHERE "customerId"='farm-test-customer';
  IF wallet <> 970000 THEN RAISE EXCEPTION 'Customer purchase wallet debit is incorrect: %',wallet; END IF;
  result := public.execute_customer_farm_trade(
    'farm-test-customer','farm-chicken','BUY',3,'farm-customer-buy-key-001','farm-approved-chicken-quote'
  );
  IF result->>'alreadyProcessed' <> 'true' THEN RAISE EXCEPTION 'Duplicate customer trade was not idempotent'; END IF;
  IF (SELECT count(*) FROM public."FarmCustomerTrade" WHERE "customerId"='farm-test-customer') <> 1 THEN
    RAISE EXCEPTION 'Idempotent replay created a duplicate trade';
  END IF;
  BEGIN
    PERFORM public.execute_customer_farm_trade(
      'farm-test-customer','farm-chicken','BUY',999,'farm-customer-buy-key-002','farm-approved-chicken-quote'
    );
    RAISE EXCEPTION 'Customer purchase exceeded available operational inventory';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Insufficient saleable operational stock%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.execute_customer_farm_trade(
      'farm-test-customer','farm-chicken','SELL',4,'farm-customer-sell-key-001','farm-approved-chicken-quote'
    );
    RAISE EXCEPTION 'Customer sold livestock not owned';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'You do not own enough available livestock%' THEN RAISE; END IF;
  END;
END $farm_trade_buy$;

DO $farm_trade_sell$
DECLARE result jsonb; qty numeric; wallet numeric; owned numeric; request_id text;
BEGIN
  result := public.request_customer_farm_sale(
    'farm-test-customer','farm-chicken',2,'farm-customer-sell-key-002','farm-approved-chicken-quote'
  );
  request_id := result->>'requestId';
  IF result->>'status'<>'PENDING_INSPECTION' THEN RAISE EXCEPTION 'Customer resale must start pending inspection'; END IF;
  SELECT "onHandQuantity" INTO qty FROM public."FarmInventoryBalance" WHERE "code"='CHICKEN';
  IF qty <> 20 THEN RAISE EXCEPTION 'Pending customer sale must not change operational stock: %',qty; END IF;
  SELECT sum(CASE WHEN "direction"='CREDIT' THEN "amountKobo" ELSE -"amountKobo" END)
    INTO wallet FROM public."LedgerEntry" WHERE "customerId"='farm-test-customer';
  IF wallet <> 970000 THEN RAISE EXCEPTION 'Pending customer sale must not credit wallet: %',wallet; END IF;
  BEGIN
    PERFORM public.request_customer_farm_sale(
      'farm-test-customer','farm-chicken',2,'farm-customer-sell-key-003','farm-approved-chicken-quote'
    );
    RAISE EXCEPTION 'Pending requests reserved more livestock than the customer owns';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Sale request exceeds available customer-owned livestock%' THEN RAISE; END IF;
  END;
  INSERT INTO public."FarmMarketQuote"
    ("id","assetId","unitPriceKobo","currency","sourceName","sourceReference","observedAt","indicative")
  VALUES ('farm-newer-chicken-quote','farm-chicken',50000,'NGN','New verified test source','TEST-SOURCE-002',now(),false);
  result := public.review_customer_farm_sale_request(
    request_id,'farm-test-admin','ACCEPT','Physical inspection passed; animal identity and condition verified'
  );
  IF result->>'status'<>'ACCEPTED' OR result->>'walletCredited'<>'true' THEN
    RAISE EXCEPTION 'Accepted sale request did not settle wallet proceeds';
  END IF;
  SELECT "onHandQuantity" INTO qty FROM public."FarmInventoryBalance" WHERE "code"='CHICKEN';
  IF qty <> 22 THEN RAISE EXCEPTION 'Accepted customer resale did not return livestock to operational stock: %',qty; END IF;
  SELECT "quantity" INTO owned FROM public."FarmCustomerHoldingBalance"
    WHERE "customerId"='farm-test-customer' AND "assetId"='farm-chicken';
  IF owned <> 1 THEN RAISE EXCEPTION 'Accepted customer sale did not reduce owned quantity: %',owned; END IF;
  SELECT sum(CASE WHEN "direction"='CREDIT' THEN "amountKobo" ELSE -"amountKobo" END)
    INTO wallet FROM public."LedgerEntry" WHERE "customerId"='farm-test-customer';
  IF wallet <> 990000 THEN RAISE EXCEPTION 'Accepted sale proceeds were not credited: %',wallet; END IF;
  IF (SELECT count(*) FROM public."LedgerEntry" WHERE "entryType"='FARM_TRADE') <> 2 THEN
    RAISE EXCEPTION 'Buy and accepted sell must each create one financial ledger entry';
  END IF;
  IF has_function_privilege('anon','public.execute_customer_farm_trade(text,text,text,numeric,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.execute_customer_farm_trade(text,text,text,numeric,text,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.execute_customer_farm_trade(text,text,text,numeric,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Customer trade RPC must only be callable by the trusted service role';
  END IF;

  result := public.request_customer_farm_sale(
    'farm-test-customer','farm-chicken',1,'farm-customer-sell-reject-key','farm-approved-chicken-quote'
  );
  request_id := result->>'requestId';
  result := public.review_customer_farm_sale_request(
    request_id,'farm-test-admin','REJECT','Inspection rejected: animal identity did not match the holding record'
  );
  IF result->>'status'<>'REJECTED' OR result->>'walletCredited'<>'false' THEN
    RAISE EXCEPTION 'Rejected resale request must not credit the customer wallet';
  END IF;
  SELECT "onHandQuantity" INTO qty FROM public."FarmInventoryBalance" WHERE "code"='CHICKEN';
  IF qty <> 22 THEN RAISE EXCEPTION 'Rejected resale must not add operational stock: %',qty; END IF;
  SELECT "quantity" INTO owned FROM public."FarmCustomerHoldingBalance"
    WHERE "customerId"='farm-test-customer' AND "assetId"='farm-chicken';
  IF owned <> 1 THEN RAISE EXCEPTION 'Rejected resale must preserve customer ownership: %',owned; END IF;
  SELECT sum(CASE WHEN "direction"='CREDIT' THEN "amountKobo" ELSE -"amountKobo" END)
    INTO wallet FROM public."LedgerEntry" WHERE "customerId"='farm-test-customer';
  IF wallet <> 990000 THEN RAISE EXCEPTION 'Rejected resale must not change wallet balance: %',wallet; END IF;

  INSERT INTO public."FarmMarketQuote"
    ("id","assetId","unitPriceKobo","currency","sourceName","sourceReference","observedAt","indicative")
  VALUES ('farm-expired-chicken-quote','farm-chicken',10000,'NGN','Expired test source','TEST-EXPIRED-001',now()-interval '25 hours',false);
  BEGIN
    PERFORM public.request_customer_farm_sale(
      'farm-test-customer','farm-chicken',1,'farm-customer-sell-expired-key','farm-expired-chicken-quote'
    );
    RAISE EXCEPTION 'Expired market quote unexpectedly accepted a resale request';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'No approved executable NGN price is available%' THEN RAISE; END IF;
  END;
END $farm_trade_sell$;

DO $farm_customer_care$
DECLARE plan jsonb; plan_id text; costs integer;
BEGIN
  plan := public.create_customer_farm_care_plan(
    'farm-test-customer','farm-chicken','Customer four-month care',current_date,1,
    'Customer-owned chicken care budget',
    '[{"description":"Feed","quantity":1,"unitCostKobo":1000},{"description":"Veterinary","quantity":1,"unitCostKobo":500}]'::jsonb
  );
  plan_id := plan->>'id';
  IF plan->>'months' <> '4' THEN RAISE EXCEPTION 'Customer care plan must be four months'; END IF;
  IF plan->>'customerId' <> 'farm-test-customer' THEN RAISE EXCEPTION 'Customer care plan ownership missing'; END IF;
  SELECT count(*) INTO costs FROM public."FarmCareCost" WHERE "planId"=plan_id;
  IF costs <> 8 THEN RAISE EXCEPTION 'Four-month customer plan should have 8 monthly cost lines, got %',costs; END IF;
  BEGIN
    PERFORM public.create_customer_farm_care_plan(
      'farm-test-customer','farm-chicken','Excess care quantity',current_date,2,
      'Must exceed owned balance',
      '[{"description":"Feed","quantity":1,"unitCostKobo":1000}]'::jsonb
    );
    RAISE EXCEPTION 'Customer created a care plan for livestock they do not own';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Care plan quantity exceeds the livestock currently owned%' THEN RAISE; END IF;
  END;
END $farm_customer_care$;

INSERT INTO public."FarmAsset" ("id","code","displayName","category","unit")
VALUES ('farm-crop-test','MAIZE','Maize test asset','CROP','kg');
INSERT INTO public."FarmMarketQuote"
 ("id","assetId","unitPriceKobo","currency","sourceName","sourceReference","observedAt","indicative")
VALUES ('farm-crop-quote','farm-crop-test',120000,'NGN','Test crop quote','TEST-CROP-001',now(),false);

DO $farm_trade_category_guard$
BEGIN
  BEGIN
    INSERT INTO public."FarmCustomerTrade"
      ("id","customerId","assetId","side","quantity","unitPriceKobo","totalKobo","quoteId",
       "idempotencyKey","inventoryMovementId","ledgerEntryId")
    VALUES ('farm-invalid-crop-trade','farm-test-customer','farm-crop-test','BUY',1,120000,120000,
      'farm-crop-quote','farm-invalid-crop-trade-key','farm-move-1','farm-ledger-1');
    RAISE EXCEPTION 'Customer farm trading unexpectedly accepted a crop asset';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Customer farm trading is restricted to active livestock, poultry and aquaculture assets%' THEN RAISE; END IF;
  END;

  BEGIN
    INSERT INTO public."FarmCustomerSaleRequest"
      ("id","customerId","assetId","quantity","quoteId","idempotencyKey")
    VALUES ('farm-invalid-crop-sale','farm-test-customer','farm-crop-test',1,
      'farm-crop-quote','farm-invalid-crop-sale-key');
    RAISE EXCEPTION 'Customer farm resale unexpectedly accepted a crop asset';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Customer farm trading is restricted to active livestock, poultry and aquaculture assets%' THEN RAISE; END IF;
  END;

  IF EXISTS (SELECT 1 FROM public."FarmCustomerTrade" WHERE "assetId"='farm-crop-test')
     OR EXISTS (SELECT 1 FROM public."FarmCustomerSaleRequest" WHERE "assetId"='farm-crop-test') THEN
    RAISE EXCEPTION 'A non-livestock asset entered customer trade history';
  END IF;
END $farm_trade_category_guard$;

\i supabase/migrations/20261223095000_boatswain_harden_farm_trigger_search_path.sql

DO $farm_trigger_search_path$
DECLARE missing_count integer;
BEGIN
  SELECT count(*) INTO missing_count
  FROM unnest(ARRAY[
    'enforce_farm_nonnegative_balance',
    'prevent_farm_ledger_mutation',
    'prevent_farm_sale_request_mutation',
    'prevent_farm_trade_mutation',
    'prevent_farm_world_interaction_mutation'
  ]) AS expected(function_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    CROSS JOIN LATERAL pg_options_to_table(p.proconfig) option
    WHERE p.proname=expected.function_name
      AND option.option_name='search_path'
      AND option.option_value='""'
  );
  IF missing_count <> 0 THEN
    RAISE EXCEPTION 'All five farm trigger functions must pin an empty search_path; missing %',missing_count;
  END IF;
END $farm_trigger_search_path$;

SELECT 'Customer farm trades, wallet ledger, stock ownership and four-month care checks passed' AS result;
