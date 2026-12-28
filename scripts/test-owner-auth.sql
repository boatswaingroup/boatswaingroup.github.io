\set ON_ERROR_STOP on

CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE TYPE public."CustomerRole" AS ENUM ('CUSTOMER','SALES','FINANCE','ADMIN','DEVELOPER');
CREATE TYPE public."CustomerAccountStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','REJECTED');

CREATE TABLE public."Customer" (
  "id" text PRIMARY KEY,
  "fullName" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "phone" text NOT NULL DEFAULT '',
  "passwordHash" text,
  "role" public."CustomerRole" NOT NULL DEFAULT 'CUSTOMER',
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "authUserId" uuid UNIQUE,
  "accountStatus" public."CustomerAccountStatus" NOT NULL DEFAULT 'PENDING'
);
CREATE TABLE public."CustomerAccountReview" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL,
  "reviewedByCustomerId" text NOT NULL,
  "previousStatus" public."CustomerAccountStatus" NOT NULL,
  "newStatus" public."CustomerAccountStatus" NOT NULL,
  "reason" text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE public."CustomerRoleReview" (
  "id" text PRIMARY KEY,
  "customerId" text NOT NULL,
  "reviewedByCustomerId" text NOT NULL,
  "previousRole" public."CustomerRole" NOT NULL,
  "newRole" public."CustomerRole" NOT NULL,
  "reason" text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  email varchar(255),
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz
);

\i supabase/migrations/20261206120004_boatswain_supabase_auth_customer_sync.sql
\i supabase/migrations/20261206124000_boatswain_first_owner_bootstrap.sql
\i supabase/migrations/20261207102000_correct_boatswain_owner_email.sql
\i supabase/migrations/20261206122640_boatswain_protect_owner_admin_role.sql
\i supabase/migrations/20261228064234_boatswain_atomic_owner_invitation.sql

BEGIN;
DO $auth_bootstrap_test$
DECLARE
  owner_auth_id uuid := gen_random_uuid();
  customer_auth_id uuid := gen_random_uuid();
  second_customer_auth_id uuid := gen_random_uuid();
  wrong_owner_auth_id uuid := gen_random_uuid();
  owner_customer_id text;
  customer_id text;
  second_customer_id text;
  wrong_owner_customer_id text;
  actual_role text;
  actual_status text;
  bootstrap_status text;
  second_admin_id text := 'qa-second-admin-' || gen_random_uuid()::text;
BEGIN
  PERFORM public.claim_boatswain_owner_invitation('boatswainnigltd@gmail.com');
  IF (SELECT "status" FROM public."OwnerBootstrap" WHERE "email"='boatswainnigltd@gmail.com')<>'INVITING' THEN
    RAISE EXCEPTION 'Owner invitation claim did not enter INVITING state';
  END IF;
  PERFORM public.fail_boatswain_owner_invitation('boatswainnigltd@gmail.com','QA simulated email delivery failure');
  IF (SELECT "status" FROM public."OwnerBootstrap" WHERE "email"='boatswainnigltd@gmail.com')<>'FAILED' THEN
    RAISE EXCEPTION 'Failed invitation delivery did not release the one-time claim';
  END IF;
  PERFORM public.claim_boatswain_owner_invitation('boatswainnigltd@gmail.com');
  PERFORM public.complete_boatswain_owner_invitation('boatswainnigltd@gmail.com',owner_auth_id);
  IF (SELECT "status" FROM public."OwnerBootstrap" WHERE "email"='boatswainnigltd@gmail.com')<>'INVITED' THEN
    RAISE EXCEPTION 'Successful invitation was not durably marked INVITED';
  END IF;
  BEGIN
    PERFORM public.claim_boatswain_owner_invitation('boatswainnigltd@gmail.com');
    RAISE EXCEPTION 'A duplicate owner invitation claim unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'The owner invitation has already been claimed or processed%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.claim_boatswain_owner_invitation('attacker@example.invalid');
    RAISE EXCEPTION 'An unapproved email unexpectedly claimed owner bootstrap';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Owner invitation is restricted to the designated Boatswain owner email%' THEN RAISE; END IF;
  END;
  IF has_function_privilege('anon','public.claim_boatswain_owner_invitation(text)','EXECUTE')
     OR has_function_privilege('authenticated','public.claim_boatswain_owner_invitation(text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.claim_boatswain_owner_invitation(text)','EXECUTE') THEN
    RAISE EXCEPTION 'Owner invitation state transitions must only be callable by service_role';
  END IF;

  INSERT INTO auth.users(id,email,raw_user_meta_data,created_at,updated_at)
  VALUES(owner_auth_id,'boatswainnigltd@gmail.com','{"full_name":"QA Boatswain Owner"}'::jsonb,now(),now());
  SELECT "id" INTO owner_customer_id FROM public."Customer" WHERE "authUserId"=owner_auth_id;
  IF owner_customer_id IS NULL THEN RAISE EXCEPTION 'Auth signup did not create a Boatswain customer profile'; END IF;
  SELECT "role"::text,"accountStatus"::text INTO actual_role,actual_status
    FROM public."Customer" WHERE "id"=owner_customer_id;
  IF actual_role<>'CUSTOMER' OR actual_status<>'PENDING' THEN
    RAISE EXCEPTION 'New auth users must start as pending customers, got role %, status %',actual_role,actual_status;
  END IF;

  UPDATE auth.users SET email_confirmed_at=now() WHERE id=owner_auth_id;
  SELECT "role"::text,"accountStatus"::text INTO actual_role,actual_status
    FROM public."Customer" WHERE "id"=owner_customer_id;
  SELECT "status" INTO bootstrap_status FROM public."OwnerBootstrap" WHERE "email"='boatswainnigltd@gmail.com';
  IF actual_role<>'ADMIN' OR actual_status<>'ACTIVE' OR bootstrap_status<>'VERIFIED' THEN
    RAISE EXCEPTION 'Verified designated owner was not promoted correctly: role %, status %, bootstrap %',actual_role,actual_status,bootstrap_status;
  END IF;

  INSERT INTO auth.users(id,email,raw_user_meta_data,created_at,updated_at)
  VALUES(customer_auth_id,'qa-customer-one@example.invalid','{"full_name":"QA Customer One"}'::jsonb,now(),now());
  SELECT "id" INTO customer_id FROM public."Customer" WHERE "authUserId"=customer_auth_id;
  UPDATE auth.users SET email_confirmed_at=now() WHERE id=customer_auth_id;
  SELECT "role"::text,"accountStatus"::text INTO actual_role,actual_status
    FROM public."Customer" WHERE "id"=customer_id;
  IF actual_role<>'CUSTOMER' OR actual_status<>'PENDING' THEN
    RAISE EXCEPTION 'Email verification must not grant ordinary customers staff privileges: role %, status %',actual_role,actual_status;
  END IF;

  INSERT INTO auth.users(id,email,raw_user_meta_data,created_at,updated_at)
  VALUES(second_customer_auth_id,'qa-customer-two@example.invalid','{"full_name":"QA Customer Two"}'::jsonb,now(),now());
  SELECT "id" INTO second_customer_id FROM public."Customer" WHERE "authUserId"=second_customer_auth_id;
  UPDATE auth.users SET email_confirmed_at=now() WHERE id=second_customer_auth_id;

  INSERT INTO auth.users(id,email,raw_user_meta_data,created_at,updated_at)
  VALUES(wrong_owner_auth_id,'boatswainngltd@gmail.com','{"full_name":"QA Misspelled Owner"}'::jsonb,now(),now());
  SELECT "id" INTO wrong_owner_customer_id FROM public."Customer" WHERE "authUserId"=wrong_owner_auth_id;
  UPDATE auth.users SET email_confirmed_at=now() WHERE id=wrong_owner_auth_id;
  SELECT "role"::text,"accountStatus"::text INTO actual_role,actual_status
    FROM public."Customer" WHERE "id"=wrong_owner_customer_id;
  IF actual_role<>'CUSTOMER' OR actual_status<>'PENDING' THEN
    RAISE EXCEPTION 'A non-designated or misspelled owner address must not receive administrator access';
  END IF;

  PERFORM public.update_customer_account_status(customer_id,owner_customer_id,'ACTIVE','QA owner approved customer');
  PERFORM public.update_customer_role(customer_id,owner_customer_id,'SALES','QA owner assigned sales role');
  SELECT "role"::text,"accountStatus"::text INTO actual_role,actual_status
    FROM public."Customer" WHERE "id"=customer_id;
  IF actual_role<>'SALES' OR actual_status<>'ACTIVE' THEN
    RAISE EXCEPTION 'Owner approval and role assignment did not update the customer: role %, status %',actual_role,actual_status;
  END IF;
  IF (SELECT count(*) FROM public."CustomerAccountReview" WHERE "customerId"=customer_id)<>1
     OR (SELECT count(*) FROM public."CustomerRoleReview" WHERE "customerId"=customer_id)<>1 THEN
    RAISE EXCEPTION 'Customer approval and role changes must create audit records';
  END IF;

  BEGIN
    PERFORM public.update_customer_account_status(second_customer_id,customer_id,'ACTIVE','QA non-admin approval attempt');
    RAISE EXCEPTION 'A non-admin customer unexpectedly approved another account';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'An active administrator is required%' THEN RAISE; END IF;
  END;

  INSERT INTO public."Customer"("id","fullName","email","phone","role","accountStatus","updatedAt")
  VALUES(second_admin_id,'QA second admin','qa-second-admin@example.invalid','', 'ADMIN','ACTIVE',now());
  BEGIN
    PERFORM public.update_customer_role(owner_customer_id,second_admin_id,'CUSTOMER','QA attempt to demote owner');
    RAISE EXCEPTION 'The owner administrator role unexpectedly changed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Administrator roles are owner-controlled%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.update_customer_account_status(owner_customer_id,second_admin_id,'SUSPENDED','QA attempt to suspend owner');
    RAISE EXCEPTION 'The owner administrator status unexpectedly changed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Administrator account status is owner-controlled%' THEN RAISE; END IF;
  END;
END
$auth_bootstrap_test$;
ROLLBACK;

SELECT 'Owner bootstrap, Auth customer sync, approval and role enforcement checks passed' AS result;
