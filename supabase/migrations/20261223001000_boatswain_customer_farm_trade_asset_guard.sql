-- Customer trading is specifically for live farm animals, poultry and aquaculture.
-- Crops, feed inputs and miscellaneous assets remain operational inventory only.
CREATE FUNCTION public.enforce_customer_farm_tradeable_asset()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_category text;
BEGIN
  SELECT "category" INTO v_category
  FROM public."FarmAsset"
  WHERE "id" = NEW."assetId" AND "active" = true;

  IF NOT FOUND OR v_category NOT IN ('LIVESTOCK','POULTRY','AQUACULTURE') THEN
    RAISE EXCEPTION 'Customer farm trading is restricted to active livestock, poultry and aquaculture assets';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "FarmCustomerTrade_tradeable_asset_guard"
BEFORE INSERT ON public."FarmCustomerTrade"
FOR EACH ROW EXECUTE FUNCTION public.enforce_customer_farm_tradeable_asset();

CREATE TRIGGER "FarmCustomerSaleRequest_tradeable_asset_guard"
BEFORE INSERT ON public."FarmCustomerSaleRequest"
FOR EACH ROW EXECUTE FUNCTION public.enforce_customer_farm_tradeable_asset();

REVOKE ALL ON FUNCTION public.enforce_customer_farm_tradeable_asset() FROM PUBLIC, anon, authenticated;
