-- Atomic staff-managed farm purchase orders and partial receiving.
-- Every received quantity creates an append-only inventory movement in the same transaction.
CREATE OR REPLACE FUNCTION public.create_farm_order(
  p_order_number text,
  p_customer_id text,
  p_supplier_name text,
  p_supplier_reference text,
  p_notes text,
  p_created_by text,
  p_lines jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order_id text := gen_random_uuid()::text;
  v_line jsonb;
  v_asset_id text;
  v_quantity numeric(18,3);
  v_unit_cost bigint;
  v_line_id text;
  v_result jsonb;
BEGIN
  IF p_order_number IS NULL OR length(trim(p_order_number)) < 4 OR length(p_order_number) > 64
     OR p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'Provide an order number and between 1 and 100 order lines';
  END IF;
  IF jsonb_array_length(p_lines) < 1 OR jsonb_array_length(p_lines) > 100 THEN
    RAISE EXCEPTION 'Provide an order number and between 1 and 100 order lines';
  END IF;
  IF p_supplier_name IS NULL OR length(trim(p_supplier_name)) < 2 OR length(p_supplier_name) > 160 THEN
    RAISE EXCEPTION 'A valid supplier name is required';
  END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."Customer" WHERE "id" = p_customer_id
  ) THEN
    RAISE EXCEPTION 'Customer record not found';
  END IF;

  INSERT INTO public."FarmOrder" (
    "id","orderNumber","customerId","status","supplierName","supplierReference",
    "notes","createdBy","createdAt","updatedAt"
  ) VALUES (
    v_order_id,trim(p_order_number),p_customer_id,'PLACED',trim(p_supplier_name),
    NULLIF(trim(COALESCE(p_supplier_reference,'')),''),left(COALESCE(p_notes,''),2000),
    p_created_by,now(),now()
  );

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines)
  LOOP
    v_asset_id := v_line->>'assetId';
    v_quantity := (v_line->>'orderedQuantity')::numeric;
    v_unit_cost := (v_line->>'unitCostKobo')::bigint;
    IF v_asset_id IS NULL OR v_quantity IS NULL OR v_quantity <= 0
       OR v_quantity > 1000000000 OR v_unit_cost IS NULL OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Each order line needs an asset, positive quantity and non-negative unit cost';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public."FarmAsset" WHERE "id"=v_asset_id AND "active"=true) THEN
      RAISE EXCEPTION 'Farm asset is not active: %',v_asset_id;
    END IF;
    v_line_id := gen_random_uuid()::text;
    INSERT INTO public."FarmOrderLine" (
      "id","orderId","assetId","description","orderedQuantity","receivedQuantity",
      "unitCostKobo","currency","createdAt"
    ) VALUES (
      v_line_id,v_order_id,v_asset_id,left(COALESCE(v_line->>'description',''),500),
      v_quantity,0,v_unit_cost,'NGN',now()
    );
  END LOOP;

  SELECT to_jsonb(o) || jsonb_build_object(
    'lines',COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l."createdAt",l."id")
      FROM public."FarmOrderLine" l WHERE l."orderId"=o."id"),'[]'::jsonb)
  ) INTO v_result FROM public."FarmOrder" o WHERE o."id"=v_order_id;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_farm_order_line(
  p_order_line_id text,
  p_quantity numeric,
  p_reference text,
  p_recorded_by text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_line public."FarmOrderLine"%ROWTYPE;
  v_order_status text;
  v_new_received numeric(18,3);
  v_new_status text;
  v_movement_id text := gen_random_uuid()::text;
  v_result jsonb;
BEGIN
  IF p_order_line_id IS NULL OR p_quantity IS NULL OR p_quantity <= 0
     OR p_quantity > 1000000000 OR p_reference IS NULL
     OR length(trim(p_reference)) < 4 OR length(p_reference) > 160 THEN
    RAISE EXCEPTION 'Provide a valid order line, positive received quantity and unique movement reference';
  END IF;

  SELECT l.* INTO v_line
  FROM public."FarmOrderLine" l
  JOIN public."FarmOrder" o ON o."id"=l."orderId"
  WHERE l."id"=p_order_line_id
  FOR UPDATE OF l,o;
  IF NOT FOUND THEN RAISE EXCEPTION 'Farm order line not found'; END IF;
  SELECT o."status" INTO v_order_status
  FROM public."FarmOrder" o WHERE o."id"=v_line."orderId";
  IF v_order_status='CANCELLED' THEN RAISE EXCEPTION 'Cancelled orders cannot receive stock'; END IF;
  v_new_received := v_line."receivedQuantity" + p_quantity;
  IF v_new_received > v_line."orderedQuantity" THEN
    RAISE EXCEPTION 'Received quantity exceeds the outstanding order quantity';
  END IF;

  INSERT INTO public."FarmInventoryMovement" (
    "id","assetId","orderLineId","movementType","quantityDelta","unitCostKobo",
    "reference","notes","recordedBy","createdAt"
  ) VALUES (
    v_movement_id,v_line."assetId",v_line."id",'PURCHASE',p_quantity,
    v_line."unitCostKobo",trim(p_reference),'Received against farm order line',p_recorded_by,now()
  );

  UPDATE public."FarmOrderLine" SET "receivedQuantity"=v_new_received
  WHERE "id"=v_line."id";
  IF NOT EXISTS (
    SELECT 1 FROM public."FarmOrderLine"
    WHERE "orderId"=v_line."orderId" AND "receivedQuantity"<"orderedQuantity"
  ) THEN
    v_new_status := 'RECEIVED';
  ELSE
    v_new_status := 'PARTIALLY_RECEIVED';
  END IF;
  UPDATE public."FarmOrder" SET "status"=v_new_status,
    "receivedAt"=CASE WHEN v_new_status='RECEIVED' THEN now() ELSE NULL END,
    "updatedAt"=now()
  WHERE "id"=v_line."orderId";

  SELECT jsonb_build_object(
    'orderLine',to_jsonb(l),
    'orderStatus',o."status",
    'movement',to_jsonb(m)
  ) INTO v_result
  FROM public."FarmOrderLine" l
  JOIN public."FarmOrder" o ON o."id"=l."orderId"
  JOIN public."FarmInventoryMovement" m ON m."id"=v_movement_id
  WHERE l."id"=v_line."id";
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_farm_order(text,text,text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.receive_farm_order_line(text,numeric,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_farm_order(text,text,text,text,text,text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.receive_farm_order_line(text,numeric,text,text) TO service_role;
