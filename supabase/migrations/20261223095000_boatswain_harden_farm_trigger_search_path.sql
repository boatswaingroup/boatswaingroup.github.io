-- Pin the search path for farm trigger functions. All application objects in
-- these trigger bodies are schema-qualified; an empty path prevents object
-- shadowing if an untrusted role can create objects in another schema.
ALTER FUNCTION public.enforce_farm_nonnegative_balance() SET search_path TO '';
ALTER FUNCTION public.prevent_farm_ledger_mutation() SET search_path TO '';
ALTER FUNCTION public.prevent_farm_sale_request_mutation() SET search_path TO '';
ALTER FUNCTION public.prevent_farm_trade_mutation() SET search_path TO '';
ALTER FUNCTION public.prevent_farm_world_interaction_mutation() SET search_path TO '';
