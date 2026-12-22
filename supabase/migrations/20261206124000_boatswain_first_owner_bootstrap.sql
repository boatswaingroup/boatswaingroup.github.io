CREATE TABLE IF NOT EXISTS public."OwnerBootstrap" (
  "email" text PRIMARY KEY,
  "status" text NOT NULL CHECK ("status" IN ('INVITING','INVITED','VERIFIED','FAILED','BLOCKED')),
  "authUserId" uuid UNIQUE,
  "invitedAt" timestamptz,
  "verifiedAt" timestamptz,
  "failureReason" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public."OwnerBootstrap" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."OwnerBootstrap" FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION private.grant_first_boatswain_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_customer_id text;
BEGIN
 IF NEW.email_confirmed_at IS NULL OR OLD.email_confirmed_at IS NOT NULL
    OR lower(coalesce(NEW.email,'')) <> 'boatswainngltd@gmail.com' THEN
   RETURN NEW;
 END IF;
 SELECT "id" INTO v_customer_id FROM public."Customer"
  WHERE "authUserId"=NEW.id AND lower("email")='boatswainngltd@gmail.com' FOR UPDATE;
 IF v_customer_id IS NULL THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM public."Customer" WHERE "role"='ADMIN' AND "id"<>v_customer_id) THEN
   UPDATE public."OwnerBootstrap"
    SET "authUserId"=NEW.id,"status"='BLOCKED',"failureReason"='An administrator already exists; owner promotion requires manual review',"updatedAt"=now()
    WHERE "email"='boatswainngltd@gmail.com' AND "status" IN ('INVITING','INVITED');
   RETURN NEW;
 END IF;
 UPDATE public."Customer"
  SET "role"='ADMIN',"accountStatus"='ACTIVE',"updatedAt"=now()::timestamp
  WHERE "id"=v_customer_id;
 UPDATE public."OwnerBootstrap"
  SET "authUserId"=NEW.id,"status"='VERIFIED',"verifiedAt"=now(),"failureReason"=NULL,"updatedAt"=now()
  WHERE "email"='boatswainngltd@gmail.com' AND "status" IN ('INVITING','INVITED');
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.grant_first_boatswain_owner() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS on_auth_user_confirmed_boatswain_owner ON auth.users;
CREATE TRIGGER on_auth_user_confirmed_boatswain_owner
AFTER UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.grant_first_boatswain_owner();