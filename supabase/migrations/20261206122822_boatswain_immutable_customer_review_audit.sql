CREATE OR REPLACE FUNCTION private.prevent_customer_review_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 RAISE EXCEPTION 'Customer account and role review history is immutable';
END; $$;
REVOKE ALL ON FUNCTION private.prevent_customer_review_mutation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER customer_account_review_immutable BEFORE UPDATE OR DELETE ON public."CustomerAccountReview" FOR EACH ROW EXECUTE FUNCTION private.prevent_customer_review_mutation();
CREATE TRIGGER customer_role_review_immutable BEFORE UPDATE OR DELETE ON public."CustomerRoleReview" FOR EACH ROW EXECUTE FUNCTION private.prevent_customer_review_mutation();