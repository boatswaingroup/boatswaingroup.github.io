CREATE TABLE public."CustomerRoleReview" (
 "id" text PRIMARY KEY,"customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "reviewedByCustomerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "previousRole" public."CustomerRole" NOT NULL,"newRole" public."CustomerRole" NOT NULL,"reason" text NOT NULL,
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK(length(trim("reason"))>=5)
);
CREATE INDEX "CustomerRoleReview_customerId_createdAt_idx" ON public."CustomerRoleReview"("customerId","createdAt");
ALTER TABLE public."CustomerRoleReview" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."CustomerRoleReview" FROM PUBLIC,anon,authenticated;
CREATE POLICY "No direct client access to customer role review audit" ON public."CustomerRoleReview" FOR ALL TO anon,authenticated USING(false) WITH CHECK(false);
CREATE OR REPLACE FUNCTION public.update_customer_role(p_customer_id text,p_admin_id text,p_role text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_customer public."Customer"%ROWTYPE; v_role public."CustomerRole";
BEGIN
 IF p_customer_id=p_admin_id THEN RAISE EXCEPTION 'Administrators cannot change their own role'; END IF;
 IF length(trim(coalesce(p_reason,'')))<5 OR length(p_reason)>1000 THEN RAISE EXCEPTION 'A role-change reason of at least five characters is required'; END IF;
 IF p_role NOT IN ('CUSTOMER','SALES','FINANCE') THEN RAISE EXCEPTION 'Role is not available for assignment through the staff console'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public."Customer" WHERE "id"=p_admin_id AND "role"='ADMIN' AND "accountStatus"='ACTIVE') THEN RAISE EXCEPTION 'An active administrator is required' USING ERRCODE='42501'; END IF;
 v_role:=p_role::public."CustomerRole";
 SELECT * INTO v_customer FROM public."Customer" WHERE "id"=p_customer_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer account not found' USING ERRCODE='P0002'; END IF;
 IF v_customer."role"=v_role THEN RETURN jsonb_build_object('id',v_customer."id",'role',v_customer."role",'changed',false); END IF;
 INSERT INTO public."CustomerRoleReview"("id","customerId","reviewedByCustomerId","previousRole","newRole","reason","createdAt")
 VALUES(gen_random_uuid()::text,p_customer_id,p_admin_id,v_customer."role",v_role,trim(p_reason),now()::timestamp);
 UPDATE public."Customer" SET "role"=v_role,"updatedAt"=now()::timestamp WHERE "id"=p_customer_id;
 RETURN jsonb_build_object('id',p_customer_id,'role',v_role,'changed',true);
END; $$;
REVOKE ALL ON FUNCTION public.update_customer_role(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_customer_role(text,text,text,text) TO service_role;