-- Undo 20261112230000_admin_field_check_draft.sql. Safe to run more than once.
-- Drops field_admin, the public wrappers, and catalog_revision. Restores the
-- coordinate guard without the field-check approval flag. That matches the
-- repo's production-like fixture: unpublished on a coordinate edit, with no
-- field_admin schema and no catalog_revision column.

do $drop_auth_trigger$
begin
  if to_regclass('auth.users') is not null then
    execute 'drop trigger if exists field_admin_grant_on_user on auth.users';
  end if;
end;
$drop_auth_trigger$;

drop function if exists public.admin_am_i_admin();
drop function if exists public.admin_move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean);
drop function if exists public.admin_confirm_spot(text, numeric, numeric, uuid);
drop function if exists public.admin_undo_spot(text, uuid, uuid);
drop function if exists public.admin_spot_checks(text[]);

drop schema if exists field_admin cascade;

alter table if exists public.catalog_settings drop column if exists catalog_revision;

create or replace function public.plant_locations_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $guard$
begin
  if tg_op = 'UPDATE'
     and (new.lat is distinct from old.lat or new.lon is distinct from old.lon) then
    new.owner_ok_at := null;
    new.owner_ok_by := null;
    if old.status = 'approved' then
      new.status := 'pending';
    end if;
  end if;
  return new;
end;
$guard$;

do $forget_draft_version$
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
      where name = '20261112230000_admin_field_check_draft'
    $sql$;
  end if;
  if has_version then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where version = '20261112230000'
    $sql$;
  end if;
end;
$forget_draft_version$;
