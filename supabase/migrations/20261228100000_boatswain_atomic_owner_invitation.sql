-- Make the first-owner invitation a single atomic, service-role-only state transition.
-- This prevents concurrent requests from issuing duplicate invitations or reopening an issued invite.
CREATE OR REPLACE FUNCTION private.claim_boatswain_owner_invitation(p_email text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claimed_email text;
  v_owner_email constant text := 'boatswainnigltd@gmail.com';
BEGIN
  IF lower(trim(COALESCE(p_email,''))) <> v_owner_email THEN
    RAISE EXCEPTION 'Owner invitation is restricted to the designated Boatswain owner email';
  END IF;

  IF EXISTS (SELECT 1 FROM public."Customer" WHERE "role"='ADMIN') THEN
    RAISE EXCEPTION 'An administrator already exists; owner bootstrap is locked for manual review';
  END IF;

  INSERT INTO public."OwnerBootstrap" ("email","status","invitedAt","failureReason","updatedAt")
  VALUES (v_owner_email,'INVITING',now(),NULL,now())
  ON CONFLICT ("email") DO UPDATE
    SET "status"='INVITING',"invitedAt"=now(),"failureReason"=NULL,"updatedAt"=now()
    WHERE public."OwnerBootstrap"."status"='FAILED'
  RETURNING "email" INTO v_claimed_email;

  IF v_claimed_email IS NULL THEN
    RAISE EXCEPTION 'The owner invitation has already been claimed or processed';
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION private.complete_boatswain_owner_invitation(p_email text,p_auth_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_updated_email text;
BEGIN
  IF lower(trim(COALESCE(p_email,''))) <> 'boatswainnigltd@gmail.com' OR p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'A valid designated owner email and Auth user ID are required';
  END IF;
  UPDATE public."OwnerBootstrap"
    SET "status"='INVITED',"authUserId"=p_auth_user_id,"failureReason"=NULL,"updatedAt"=now()
    WHERE "email"='boatswainnigltd@gmail.com' AND "status"='INVITING'
  RETURNING "email" INTO v_updated_email;
  IF v_updated_email IS NULL THEN
    RAISE EXCEPTION 'Owner invitation claim was lost; manual reconciliation is required';
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION private.fail_boatswain_owner_invitation(p_email text,p_reason text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_updated_email text;
BEGIN
  IF lower(trim(COALESCE(p_email,''))) <> 'boatswainnigltd@gmail.com' THEN
    RAISE EXCEPTION 'Owner invitation is restricted to the designated Boatswain owner email';
  END IF;
  UPDATE public."OwnerBootstrap"
    SET "status"='FAILED',"failureReason"=left(COALESCE(NULLIF(trim(p_reason),''),'Invitation delivery failed'),500),"updatedAt"=now()
    WHERE "email"='boatswainnigltd@gmail.com' AND "status"='INVITING';
  RETURNING "email" INTO v_updated_email;
  IF v_updated_email IS NULL THEN
    RAISE EXCEPTION 'Owner invitation state could not be marked failed; manual reconciliation is required';
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.claim_boatswain_owner_invitation(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.complete_boatswain_owner_invitation(text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.fail_boatswain_owner_invitation(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.claim_boatswain_owner_invitation(text) TO service_role;
GRANT EXECUTE ON FUNCTION private.complete_boatswain_owner_invitation(text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION private.fail_boatswain_owner_invitation(text,text) TO service_role;
