-- Farm inventory is an auditable operational ledger, not a simulated market balance.
-- Opening stock must be recorded from verified physical counts; project-brief quantities are not seeded.
CREATE TABLE public."FarmAsset" (
  "id" text PRIMARY KEY,
  "code" text NOT NULL UNIQUE,
  "displayName" text NOT NULL,
  "category" text NOT NULL CHECK ("category" IN ('LIVESTOCK','POULTRY','AQUACULTURE','CROP','INPUT','OTHER')),
  "unit" text NOT NULL CHECK (length(trim("unit")) BETWEEN 1 AND 24),
  "active" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public."FarmOrder" (
  "id" text PRIMARY KEY,
  "orderNumber" text NOT NULL UNIQUE,
  "customerId" text REFERENCES public."Customer"("id") ON DELETE RESTRICT,
  "status" text NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','PLACED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED')),
  "supplierName" text,
  "supplierReference" text,
  "notes" text NOT NULL DEFAULT '',
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "receivedAt" timestamptz
);

CREATE TABLE public."FarmOrderLine" (
  "id" text PRIMARY KEY,
  "orderId" text NOT NULL REFERENCES public."FarmOrder"("id") ON DELETE RESTRICT,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "description" text NOT NULL DEFAULT '',
  "orderedQuantity" numeric(18,3) NOT NULL CHECK ("orderedQuantity" > 0),
  "receivedQuantity" numeric(18,3) NOT NULL DEFAULT 0 CHECK ("receivedQuantity" >= 0 AND "receivedQuantity" <= "orderedQuantity"),
  "unitCostKobo" bigint NOT NULL CHECK ("unitCostKobo" >= 0),
  "currency" text NOT NULL DEFAULT 'NGN' CHECK ("currency" = 'NGN'),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("orderId","assetId","id")
);

CREATE TABLE public."FarmInventoryMovement" (
  "id" text PRIMARY KEY,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "orderLineId" text REFERENCES public."FarmOrderLine"("id") ON DELETE RESTRICT,
  "movementType" text NOT NULL CHECK ("movementType" IN ('OPENING','PURCHASE','SALE','LOSS','ADJUSTMENT','TRANSFER_IN','TRANSFER_OUT')),
  "quantityDelta" numeric(18,3) NOT NULL CHECK ("quantityDelta" <> 0),
  "unitCostKobo" bigint NOT NULL CHECK ("unitCostKobo" >= 0),
  "reference" text NOT NULL,
  "notes" text NOT NULL DEFAULT '',
  "recordedBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CHECK (
    ("movementType" IN ('OPENING','PURCHASE','TRANSFER_IN') AND "quantityDelta" > 0)
    OR ("movementType" IN ('SALE','LOSS','TRANSFER_OUT') AND "quantityDelta" < 0)
    OR "movementType" = 'ADJUSTMENT'
  )
);
CREATE UNIQUE INDEX "FarmInventoryMovement_reference_key" ON public."FarmInventoryMovement"("reference");
CREATE INDEX "FarmInventoryMovement_asset_created_idx" ON public."FarmInventoryMovement"("assetId","createdAt" DESC);
CREATE INDEX "FarmOrder_status_created_idx" ON public."FarmOrder"("status","createdAt" DESC);
CREATE INDEX "FarmOrderLine_order_idx" ON public."FarmOrderLine"("orderId");

-- External or manually entered market observations are separate from acquisition cost.
CREATE TABLE public."FarmMarketQuote" (
  "id" text PRIMARY KEY,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "unitPriceKobo" bigint NOT NULL CHECK ("unitPriceKobo" >= 0),
  "currency" text NOT NULL DEFAULT 'NGN' CHECK ("currency" = 'NGN'),
  "sourceName" text NOT NULL,
  "sourceReference" text,
  "observedAt" timestamptz NOT NULL,
  "recordedAt" timestamptz NOT NULL DEFAULT now(),
  "indicative" boolean NOT NULL DEFAULT true,
  "recordedBy" text
);
CREATE INDEX "FarmMarketQuote_asset_observed_idx" ON public."FarmMarketQuote"("assetId","observedAt" DESC);

-- Four-month care budgets are planning records, not proof that a service was delivered.
CREATE TABLE public."FarmCarePlan" (
  "id" text PRIMARY KEY,
  "assetId" text NOT NULL REFERENCES public."FarmAsset"("id") ON DELETE RESTRICT,
  "title" text NOT NULL,
  "startDate" date NOT NULL,
  "months" integer NOT NULL CHECK ("months" IN (2,4,6,12)),
  "plannedQuantity" numeric(18,3) NOT NULL CHECK ("plannedQuantity" > 0),
  "monthlyCostKobo" bigint NOT NULL CHECK ("monthlyCostKobo" >= 0),
  "currency" text NOT NULL DEFAULT 'NGN' CHECK ("currency" = 'NGN'),
  "notes" text NOT NULL DEFAULT '',
  "createdBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CHECK ("startDate" + ("months" || ' months')::interval > "startDate")
);

CREATE TABLE public."FarmCareCost" (
  "id" text PRIMARY KEY,
  "planId" text NOT NULL REFERENCES public."FarmCarePlan"("id") ON DELETE RESTRICT,
  "periodStart" date NOT NULL,
  "description" text NOT NULL,
  "quantity" numeric(18,3) NOT NULL CHECK ("quantity" > 0),
  "unitCostKobo" bigint NOT NULL CHECK ("unitCostKobo" >= 0),
  "actualCostKobo" bigint CHECK ("actualCostKobo" IS NULL OR "actualCostKobo" >= 0),
  "serviceReference" text,
  "recordedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("planId","periodStart","description")
);

CREATE VIEW public."FarmInventoryBalance" AS
SELECT a."id" AS "assetId", a."code", a."displayName", a."category", a."unit",
       COALESCE(sum(m."quantityDelta"),0)::numeric(18,3) AS "onHandQuantity",
       CASE WHEN COALESCE(sum(m."quantityDelta"),0) > 0
         THEN round(sum(m."quantityDelta" * m."unitCostKobo") / NULLIF(sum(m."quantityDelta"),0))::bigint
         ELSE NULL END AS "weightedAcquisitionCostKobo",
       max(m."createdAt") AS "lastMovementAt"
FROM public."FarmAsset" a
LEFT JOIN public."FarmInventoryMovement" m ON m."assetId"=a."id"
GROUP BY a."id",a."code",a."displayName",a."category",a."unit";

CREATE FUNCTION public.enforce_farm_nonnegative_balance()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_quantity numeric(18,3);
BEGIN
  -- Serialize movements per asset so two concurrent sales cannot oversell stock.
  PERFORM 1 FROM public."FarmAsset" WHERE "id"=NEW."assetId" FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Farm asset does not exist'; END IF;
  SELECT COALESCE(sum("quantityDelta"),0) INTO current_quantity
  FROM public."FarmInventoryMovement" WHERE "assetId"=NEW."assetId";
  IF current_quantity + NEW."quantityDelta" < 0 THEN
    RAISE EXCEPTION 'Farm movement would make stock negative for asset %',NEW."assetId";
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "FarmInventoryMovement_nonnegative"
BEFORE INSERT ON public."FarmInventoryMovement"
FOR EACH ROW EXECUTE FUNCTION public.enforce_farm_nonnegative_balance();

CREATE FUNCTION public.prevent_farm_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Farm inventory and market quote records are append-only; create a correcting entry instead.';
END;
$$;
CREATE TRIGGER "FarmInventoryMovement_immutable"
BEFORE UPDATE OR DELETE ON public."FarmInventoryMovement"
FOR EACH ROW EXECUTE FUNCTION public.prevent_farm_ledger_mutation();
CREATE TRIGGER "FarmMarketQuote_immutable"
BEFORE UPDATE OR DELETE ON public."FarmMarketQuote"
FOR EACH ROW EXECUTE FUNCTION public.prevent_farm_ledger_mutation();

INSERT INTO public."FarmAsset" ("id","code","displayName","category","unit") VALUES
  ('farm-cattle','CATTLE','Cattle','LIVESTOCK','head'),
  ('farm-chicken','CHICKEN','Chicken','POULTRY','bird'),
  ('farm-horse','HORSE','Horse','LIVESTOCK','head'),
  ('farm-fish','FISH','Fish','AQUACULTURE','fish')
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE public."FarmAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmOrderLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmInventoryMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmMarketQuote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmCarePlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FarmCareCost" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."FarmAsset",public."FarmOrder",public."FarmOrderLine",
  public."FarmInventoryMovement",public."FarmMarketQuote",public."FarmCarePlan",
  public."FarmCareCost",public."FarmInventoryBalance" FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public."FarmAsset",public."FarmOrder",public."FarmOrderLine",
  public."FarmCarePlan",public."FarmCareCost" TO service_role;
GRANT SELECT,INSERT ON public."FarmInventoryMovement",public."FarmMarketQuote" TO service_role;
GRANT SELECT ON public."FarmInventoryBalance" TO service_role;
