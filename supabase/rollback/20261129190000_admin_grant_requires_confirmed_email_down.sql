-- Undo 20261129190000_admin_grant_requires_confirmed_email.sql.
-- Restores the migration-4 grant, which does not check email confirmation.
-- Safe to run more than once.

create or replace function field_admin.grant_matching_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into field_admin.admins (user_id, display_name)
  select users.id, pg_catalog.btrim(allowed.display_name)
  from auth.users as users
  join field_admin.admin_emails as allowed
    on allowed.email = lower(users.email)
  on conflict (user_id) do update
    set display_name = excluded.display_name;

  insert into field_admin.admin_communities (user_id, community_id)
  select users.id, 'quail-creek'
  from auth.users as users
  join field_admin.admin_emails as allowed
    on allowed.email = lower(users.email)
  on conflict do nothing;

  return new;
end;
$function$;

revoke all on function field_admin.grant_matching_admins() from public, anon, authenticated, service_role;

do $restore_user_grant$
begin
  if to_regclass('auth.users') is null then
    return;
  end if;
  execute 'drop trigger if exists field_admin_grant_on_user on auth.users';
  execute $sql$
    create trigger field_admin_grant_on_user
      after insert or update of email on auth.users
      for each row
      execute function field_admin.grant_matching_admins()
  $sql$;
end;
$restore_user_grant$;

do $forget_confirmed_grant_version$
declare
  has_name boolean;
  has_version boolean;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    return;
  end if;
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'name'
  ) into has_name;
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
      and column_name = 'version'
  ) into has_version;
  if has_name then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where name = '20261129190000_admin_grant_requires_confirmed_email'
    $sql$;
  end if;
  if has_version then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where version = '20261129190000'
    $sql$;
  end if;
end;
$forget_confirmed_grant_version$;
