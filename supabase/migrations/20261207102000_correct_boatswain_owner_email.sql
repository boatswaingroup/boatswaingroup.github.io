-- Correct the one-time Boatswain owner address and supersede the typo invitation.
create or replace function private.grant_first_boatswain_owner()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_customer_id text;
begin
 if new.email_confirmed_at is null or old.email_confirmed_at is not null
    or lower(coalesce(new.email,'')) <> 'boatswainnigltd@gmail.com' then return new; end if;
 select "id" into v_customer_id from public."Customer"
  where "authUserId"=new.id and lower("email")='boatswainnigltd@gmail.com' for update;
 if v_customer_id is null then return new; end if;
 if exists(select 1 from public."Customer" where "role"='ADMIN' and "id"<>v_customer_id) then
  update public."OwnerBootstrap" set "authUserId"=new.id,"status"='BLOCKED',
   "failureReason"='An administrator already exists; owner promotion requires manual review',"updatedAt"=now()
   where "email"='boatswainnigltd@gmail.com' and "status" in ('INVITING','INVITED');
  return new;
 end if;
 update public."Customer" set "role"='ADMIN',"accountStatus"='ACTIVE',"updatedAt"=now()::timestamp where "id"=v_customer_id;
 update public."OwnerBootstrap" set "authUserId"=new.id,"status"='VERIFIED',"verifiedAt"=now(),
  "failureReason"=null,"updatedAt"=now()
  where "email"='boatswainnigltd@gmail.com' and "status" in ('INVITING','INVITED');
 return new;
end; $function$;
update public."OwnerBootstrap" set "status"='FAILED',
 "failureReason"='Superseded: invitation used a misspelled owner email address',"updatedAt"=now()
 where lower("email")='boatswainngltd@gmail.com' and "status" in ('INVITING','INVITED');
insert into public."OwnerBootstrap" ("email","status","failureReason","invitedAt")
values ('boatswainnigltd@gmail.com','FAILED','Corrected owner email; invitation not yet sent',now())
on conflict ("email") do nothing;
