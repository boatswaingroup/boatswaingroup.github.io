ALTER TABLE public."Customer" ALTER COLUMN "passwordHash" DROP NOT NULL;
CREATE OR REPLACE FUNCTION private.handle_new_boatswain_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public."Customer" ("id","fullName","email","phone","passwordHash","role","createdAt","updatedAt","authUserId")
  VALUES (gen_random_uuid()::text,COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''),split_part(NEW.email,'@',1)),lower(NEW.email),COALESCE(NULLIF(NEW.raw_user_meta_data->>'phone',''),''),NULL,'CUSTOMER',COALESCE(NEW.created_at,now())::timestamp,now()::timestamp,NEW.id)
  ON CONFLICT ("authUserId") DO UPDATE SET "email"=EXCLUDED."email","fullName"=EXCLUDED."fullName","phone"=EXCLUDED."phone","updatedAt"=now()::timestamp;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.handle_new_boatswain_user() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created_boatswain ON auth.users;
CREATE TRIGGER on_auth_user_created_boatswain AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION private.handle_new_boatswain_user();