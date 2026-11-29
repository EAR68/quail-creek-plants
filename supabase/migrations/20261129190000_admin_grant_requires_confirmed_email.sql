-- Grant an allow-listed person only after the auth email is confirmed.
-- Do not apply to qcw-production (uagcaktdfuydmthawjig) or qcw-staging
-- until Eric approves. Pending. See docs/prod-migration-plan.md.

create or replace function field_admin.grant_matching_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- An auth insert grants only when the email is already confirmed.
  -- An auth update grants when confirmation goes from null to a time,
  -- and also when an already confirmed user changes email. Any other
  -- auth update returns. The allow-list trigger still reaches the
  -- inserts below, which keep the same confirmation filter.
  if tg_table_schema = 'auth' and tg_table_name = 'users' then
    if tg_op = 'INSERT' and new.email_confirmed_at is null then
      return new;
    end if;
    if tg_op = 'UPDATE' then
      if old.email_confirmed_at is null and new.email_confirmed_at is not null then
        null;
      elsif new.email_confirmed_at is not null and old.email is distinct from new.email then
        null;
      else
        return new;
      end if;
    end if;
  end if;

  insert into field_admin.admins (user_id, display_name)
  select users.id, pg_catalog.btrim(allowed.display_name)
  from auth.users as users
  join field_admin.admin_emails as allowed
    on allowed.email = lower(users.email)
  where users.email_confirmed_at is not null
  on conflict (user_id) do update
    set display_name = excluded.display_name;

  insert into field_admin.admin_communities (user_id, community_id)
  select users.id, 'quail-creek'
  from auth.users as users
  join field_admin.admin_emails as allowed
    on allowed.email = lower(users.email)
  where users.email_confirmed_at is not null
  on conflict do nothing;

  return new;
end;
$function$;

revoke all on function field_admin.grant_matching_admins() from public, anon, authenticated, service_role;

do $rebind_user_grant$
begin
  if to_regclass('auth.users') is null then
    return;
  end if;
  execute 'drop trigger if exists field_admin_grant_on_user on auth.users';
  execute $sql$
    create trigger field_admin_grant_on_user
      after insert or update of email, email_confirmed_at on auth.users
      for each row
      execute function field_admin.grant_matching_admins()
  $sql$;
end;
$rebind_user_grant$;
