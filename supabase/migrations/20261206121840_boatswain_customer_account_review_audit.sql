CREATE TABLE public."CustomerAccountReview" (
 "id" text PRIMARY KEY,"customerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "reviewedByCustomerId" text NOT NULL REFERENCES public."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "previousStatus" public."CustomerAccountStatus" NOT NULL,"newStatus" public."CustomerAccountStatus" NOT NULL,
 "reason" text NOT NULL,"createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK(length(trim("reason"))>=5)
);
CREATE INDEX "CustomerAccountReview_customerId_createdAt_idx" ON public."CustomerAccountReview"("customerId","createdAt");
CREATE INDEX "CustomerAccountReview_reviewedByCustomerId_createdAt_idx" ON public."CustomerAccountReview"("reviewedByCustomerId","createdAt");
ALTER TABLE public."CustomerAccountReview" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."CustomerAccountReview" FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.update_customer_account_status(p_customer_id text,p_admin_id text,p_status text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_customer public."Customer"%ROWTYPE; v_status public."CustomerAccountStatus";
BEGIN
 IF p_customer_id=p_admin_id THEN RAISE EXCEPTION 'Administrators cannot approve or suspend their own account'; END IF;
 IF length(trim(coalesce(p_reason,'')))<5 OR length(p_reason)>1000 THEN RAISE EXCEPTION 'A review reason of at least five characters is required'; END IF;
 IF p_status NOT IN ('PENDING','ACTIVE','SUSPENDED','REJECTED') THEN RAISE EXCEPTION 'Invalid customer account status'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public."Customer" WHERE "id"=p_admin_id AND "role"='ADMIN' AND "accountStatus"='ACTIVE') THEN RAISE EXCEPTION 'An active administrator is required' USING ERRCODE='42501'; END IF;
 v_status:=p_status::public."CustomerAccountStatus";
 SELECT * INTO v_customer FROM public."Customer" WHERE "id"=p_customer_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer account not found' USING ERRCODE='P0002'; END IF;
 IF v_customer."accountStatus"=v_status THEN RETURN jsonb_build_object('id',v_customer."id",'accountStatus',v_customer."accountStatus",'changed',false); END IF;
 INSERT INTO public."CustomerAccountReview"("id","customerId","reviewedByCustomerId","previousStatus","newStatus","reason","createdAt")
 VALUES(gen_random_uuid()::text,p_customer_id,p_admin_id,v_customer."accountStatus",v_status,trim(p_reason),now()::timestamp);
 UPDATE public."Customer" SET "accountStatus"=v_status,"updatedAt"=now()::timestamp WHERE "id"=p_customer_id;
 RETURN jsonb_build_object('id',p_customer_id,'accountStatus',v_status,'changed',true);
END; $$;
REVOKE ALL ON FUNCTION public.update_customer_account_status(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_customer_account_status(text,text,text,text) TO service_role;