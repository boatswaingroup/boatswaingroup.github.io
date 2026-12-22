-- Persist the four-month livestock care budget as an atomic, itemized monthly schedule.
-- These are planned costs; actual service delivery and actual costs are recorded separately.
CREATE OR REPLACE FUNCTION public.create_farm_care_plan(
  p_asset_id text,
  p_title text,
  p_start_date date,
  p_months integer,
  p_planned_quantity numeric,
  p_notes text,
  p_created_by text,
  p_cost_items jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan_id text := gen_random_uuid()::text;
  v_month integer;
  v_item jsonb;
  v_description text;
  v_quantity numeric(18,3);
  v_unit_cost bigint;
  v_monthly_total numeric := 0;
  v_plan jsonb;
BEGIN
  IF p_asset_id IS NULL OR p_title IS NULL OR length(trim(p_title)) < 3 OR length(p_title) > 160
     OR p_start_date IS NULL OR p_months IS NULL OR p_months NOT IN (2,4,6,12)
     OR p_planned_quantity IS NULL OR p_planned_quantity <= 0 OR p_planned_quantity > 1000000000
     OR p_cost_items IS NULL OR jsonb_typeof(p_cost_items) <> 'array' THEN
    RAISE EXCEPTION 'Provide a valid asset, title, start date, planning period, quantity and cost items';
  END IF;
  IF jsonb_array_length(p_cost_items) < 1 OR jsonb_array_length(p_cost_items) > 50 THEN
    RAISE EXCEPTION 'A care plan needs between 1 and 50 itemized monthly cost lines';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."FarmAsset" WHERE "id"=p_asset_id AND "active"=true) THEN
    RAISE EXCEPTION 'Farm asset is not active';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_cost_items)
  LOOP
    v_description := trim(COALESCE(v_item->>'description',''));
    v_quantity := (v_item->>'quantity')::numeric;
    v_unit_cost := (v_item->>'unitCostKobo')::bigint;
    IF length(v_description) < 2 OR length(v_description) > 160
       OR v_quantity IS NULL OR v_quantity <= 0 OR v_quantity > 1000000000
       OR v_unit_cost IS NULL OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Each care cost needs a description, positive quantity and non-negative unit cost';
    END IF;
    v_monthly_total := v_monthly_total + (v_quantity * v_unit_cost);
  END LOOP;
  IF v_monthly_total > 9000000000000000000 THEN
    RAISE EXCEPTION 'Monthly care plan cost exceeds the supported limit';
  END IF;

  INSERT INTO public."FarmCarePlan" (
    "id","assetId","title","startDate","months","plannedQuantity",
    "monthlyCostKobo","currency","notes","createdBy","createdAt"
  ) VALUES (
    v_plan_id,p_asset_id,trim(p_title),p_start_date,p_months,p_planned_quantity,
    v_monthly_total::bigint,'NGN',left(COALESCE(p_notes,''),2000),p_created_by,now()
  );

  FOR v_month IN 0..(p_months - 1)
  LOOP
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_cost_items)
    LOOP
      INSERT INTO public."FarmCareCost" (
        "id","planId","periodStart","description","quantity","unitCostKobo",
        "actualCostKobo","serviceReference","recordedAt"
      ) VALUES (
        gen_random_uuid()::text,v_plan_id,(p_start_date + make_interval(months => v_month))::date,
        trim(v_item->>'description'),(v_item->>'quantity')::numeric,
        (v_item->>'unitCostKobo')::bigint,NULL,NULL,now()
      );
    END LOOP;
  END LOOP;

  SELECT to_jsonb(p) || jsonb_build_object(
    'costs',COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c."periodStart",c."description")
      FROM public."FarmCareCost" c WHERE c."planId"=p."id"),'[]'::jsonb)
  ) INTO v_plan FROM public."FarmCarePlan" p WHERE p."id"=v_plan_id;
  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.create_farm_care_plan(text,text,date,integer,numeric,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_farm_care_plan(text,text,date,integer,numeric,text,text,jsonb) TO service_role;
