-- Add a dedicated technical role; it is not an administrator role.
alter type public."CustomerRole" add value if not exists 'DEVELOPER';

create or replace function private.grant_boatswain_developer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null
     and new.email_confirmed_at is not null
     and lower(new.email) = 'demtaiwo1@gmail.com' then
    update public."Customer"
       set role = 'DEVELOPER'::public."CustomerRole",
           "updatedAt" = now()
     where "authUserId" = new.id
       and lower(email) = 'demtaiwo1@gmail.com'
       and role <> 'ADMIN'::public."CustomerRole";
  end if;
  return new;
end;
$$;

revoke all on function private.grant_boatswain_developer() from public, anon, authenticated;
drop trigger if exists boatswain_developer_email_verified on auth.users;
create trigger boatswain_developer_email_verified
after update of email_confirmed_at on auth.users
for each row execute function private.grant_boatswain_developer();
