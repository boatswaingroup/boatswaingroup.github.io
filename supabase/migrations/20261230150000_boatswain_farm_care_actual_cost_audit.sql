-- Record actual delivery against a planned monthly care-cost line with an auditable staff identity.
ALTER TABLE public."FarmCareCost"
  ADD COLUMN IF NOT EXISTS "actualRecordedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "actualRecordedBy" text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'FarmCareCost_actualRecordedBy_fkey'
      AND conrelid = 'public."FarmCareCost"'::regclass
  ) THEN
    ALTER TABLE public."FarmCareCost"
      ADD CONSTRAINT "FarmCareCost_actualRecordedBy_fkey"
      FOREIGN KEY ("actualRecordedBy") REFERENCES public."Customer"("id") ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE public."FarmCareCost"
  DROP CONSTRAINT IF EXISTS "FarmCareCost_actual_audit_pair_check";
ALTER TABLE public."FarmCareCost"
  ADD CONSTRAINT "FarmCareCost_actual_audit_pair_check"
  CHECK (
    ("actualCostKobo" IS NULL AND "actualRecordedAt" IS NULL AND "actualRecordedBy" IS NULL AND "serviceReference" IS NULL)
    OR
    ("actualCostKobo" IS NOT NULL AND "actualCostKobo" >= 0 AND "actualRecordedAt" IS NOT NULL AND "actualRecordedBy" IS NOT NULL AND length(trim(COALESCE("serviceReference",''))) >= 4)
  );

CREATE OR REPLACE FUNCTION public.record_farm_care_cost(
  p_cost_id text,
  p_actual_cost_kobo bigint,
  p_service_reference text,
  p_staff_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_cost public."FarmCareCost"%ROWTYPE;
BEGIN
  IF p_cost_id IS NULL OR p_actual_cost_kobo IS NULL OR p_actual_cost_kobo < 0
     OR p_service_reference IS NULL OR length(trim(p_service_reference)) < 4
     OR length(p_service_reference) > 160 OR p_staff_id IS NULL THEN
    RAISE EXCEPTION 'A planned care-cost line, non-negative actual cost, service reference and staff identity are required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public."Customer"
    WHERE "id" = p_staff_id AND "role" = 'ADMIN' AND "accountStatus" = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Only an active Boatswain administrator may record actual care costs';
  END IF;

  UPDATE public."FarmCareCost"
  SET "actualCostKobo" = p_actual_cost_kobo,
      "serviceReference" = trim(p_service_reference),
      "actualRecordedAt" = now(),
      "actualRecordedBy" = p_staff_id
  WHERE "id" = p_cost_id
    AND "actualCostKobo" IS NULL
    AND "actualRecordedAt" IS NULL
  RETURNING * INTO v_cost;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Care-cost line not found or actual service cost has already been recorded';
  END IF;

  RETURN to_jsonb(v_cost);
END;
$$;

REVOKE ALL ON FUNCTION public.record_farm_care_cost(text,bigint,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_farm_care_cost(text,bigint,text,text) TO service_role;
