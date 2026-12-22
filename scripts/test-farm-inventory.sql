\set ON_ERROR_STOP on
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE TABLE public."Customer" ("id" text PRIMARY KEY);
INSERT INTO public."Customer" ("id") VALUES ('farm-test-customer');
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

SELECT 'Farm inventory and 3D world interaction integration checks passed' AS result;
