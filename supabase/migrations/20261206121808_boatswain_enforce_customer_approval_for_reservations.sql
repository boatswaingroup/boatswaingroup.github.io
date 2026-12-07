CREATE OR REPLACE FUNCTION public.create_plot_reservation(p_customer_id text, p_plot_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_plot public."Plot"%ROWTYPE; v_reservation public."Reservation"%ROWTYPE;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public."Customer" WHERE "id"=p_customer_id AND "accountStatus"='ACTIVE' AND "role"='CUSTOMER') THEN
  RAISE EXCEPTION 'Customer account must be approved before reserving a plot' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_plot FROM public."Plot" WHERE "id"=p_plot_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Plot not found' USING ERRCODE='P0002'; END IF;
 UPDATE public."Reservation" SET "status"='EXPIRED',"updatedAt"=now()::timestamp WHERE "plotId"=p_plot_id AND "status"='ACTIVE' AND "expiresAt"<=now();
 IF v_plot."status"='RESERVED' AND NOT EXISTS (SELECT 1 FROM public."Reservation" WHERE "plotId"=p_plot_id AND "status"='ACTIVE' AND "expiresAt">now()) THEN
  UPDATE public."Plot" SET "status"='AVAILABLE',"updatedAt"=now()::timestamp WHERE "id"=p_plot_id;
  v_plot."status":='AVAILABLE';
 END IF;
 IF v_plot."status"<>'AVAILABLE' THEN RAISE EXCEPTION 'This plot is not currently available' USING ERRCODE='P0001'; END IF;
 INSERT INTO public."Reservation" ("id","customerId","plotId","status","expiresAt","createdAt","updatedAt")
 VALUES (gen_random_uuid()::text,p_customer_id,p_plot_id,'ACTIVE',now()+interval '20 minutes',now()::timestamp,now()::timestamp)
 RETURNING * INTO v_reservation;
 UPDATE public."Plot" SET "status"='RESERVED',"updatedAt"=now()::timestamp WHERE "id"=p_plot_id;
 RETURN jsonb_build_object('id',v_reservation."id",'customerId',v_reservation."customerId",'plotId',v_reservation."plotId",'status',v_reservation."status",'expiresAt',v_reservation."expiresAt",'createdAt',v_reservation."createdAt");
END; $$;
REVOKE ALL ON FUNCTION public.create_plot_reservation(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_plot_reservation(text,text) TO service_role;