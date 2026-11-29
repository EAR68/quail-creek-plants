-- Undo 20261129140000_community_groundwork.sql. Safe to run more than once.
-- Do not run this until Eric asks for it. When the backup table is still
-- there, this restores the policies, photo_spots view, and field_admin
-- functions saved by that migration, then drops the community columns and
-- tables. A second run finds no backup and only repeats the drops.
-- It does not change catalog rows.

do $unshield_backup$
begin
  if to_regclass('field_admin.community_groundwork_backup') is not null then
    -- Migration 5 forces row security with no policies. Lift that before
    -- reading the saved definitions, including when this script is used
    -- without the migration-5 undo.
    execute 'alter table field_admin.community_groundwork_backup no force row level security';
    execute 'alter table field_admin.community_groundwork_backup disable row level security';
  end if;
end;
$unshield_backup$;

do $drop_stamp_trigger$
begin
  if to_regclass('field_admin.location_audit') is not null then
    execute 'drop trigger if exists field_admin_stamp_audit_community on field_admin.location_audit';
  end if;
end;
$drop_stamp_trigger$;

do $restore_functions$
declare
  rec record;
begin
  if to_regclass('field_admin.community_groundwork_backup') is null then
    return;
  end if;

  for rec in
    select detail->>'definition' as definition
    from field_admin.community_groundwork_backup
    where kind = 'function'
    order by id
  loop
    if rec.definition is not null then
      execute rec.definition;
    end if;
  end loop;
end;
$restore_functions$;

do $drop_groundwork_functions$
begin
  if to_regnamespace('field_admin') is not null then
    execute 'drop function if exists field_admin.bump_revision(text)';
    execute 'drop function if exists field_admin.require_spot_admin(text)';
    execute 'drop function if exists field_admin.stamp_audit_community()';
  end if;
end;
$drop_groundwork_functions$;

do $restore_policies$
declare
  rec record;
  roles_sql text;
begin
  if to_regclass('field_admin.community_groundwork_backup') is null then
    return;
  end if;

  for rec in
    select detail
    from field_admin.community_groundwork_backup
    where kind = 'policy'
    order by id
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      rec.detail->>'name',
      rec.detail->>'table'
    );
    select pg_catalog.string_agg(quote_ident(value), ', ' order by value)
      into roles_sql
    from pg_catalog.jsonb_array_elements_text(rec.detail->'roles') as value;
    if roles_sql is null or roles_sql = '' then
      roles_sql := 'public';
    end if;
    execute format(
      'create policy %I on public.%I for select to %s using (%s)',
      rec.detail->>'name',
      rec.detail->>'table',
      roles_sql,
      rec.detail->>'qual'
    );
  end loop;
end;
$restore_policies$;

do $restore_view$
declare
  def text;
begin
  if to_regclass('field_admin.community_groundwork_backup') is null then
    return;
  end if;

  select detail->>'definition'
    into def
  from field_admin.community_groundwork_backup
  where kind = 'view'
    and object_name = 'public.photo_spots';
  if def is not null then
    execute 'create or replace view public.photo_spots with (security_invoker = false) as ' || def;
    revoke all on table public.photo_spots from public, anon, authenticated;
    grant select on table public.photo_spots to anon, authenticated;
  end if;
end;
$restore_view$;

alter table if exists public.photos drop constraint if exists photos_location_community_fk;
alter table if exists public.photos drop constraint if exists photos_plant_community_fk;
alter table if exists public.photos drop constraint if exists photos_community_id_prefix;
alter table if exists public.photos drop column if exists community_id;

alter table if exists public.plant_locations drop constraint if exists plant_locations_plant_community_fk;
alter table if exists public.plant_locations drop constraint if exists plant_locations_community_id_prefix;
alter table if exists public.plant_locations drop constraint if exists plant_locations_id_community_key;
alter table if exists public.plant_locations drop column if exists community_id;

alter table if exists public.plants drop constraint if exists plants_community_id_prefix;
alter table if exists public.plants drop constraint if exists plants_id_community_key;
alter table if exists public.plants drop column if exists community_id;

alter table if exists field_admin.location_audit drop column if exists community_id;

do $drop_release_column$
begin
  if to_regclass('public.catalog_releases') is not null then
    execute 'alter table public.catalog_releases drop column if exists community_id';
  end if;
end;
$drop_release_column$;

drop table if exists field_admin.admin_communities;
drop table if exists public.communities;
drop table if exists field_admin.community_groundwork_backup;

-- apply_migration stores an apply-time version, not the filename.
-- Staging recorded 20261129155026 for 20261129140000_community_groundwork.
-- Delete that row by name when the column exists, and also by either version.
-- No-op when the table or those columns are absent.
do $forget_groundwork_version$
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
      where name = '20261129140000_community_groundwork'
    $sql$;
  end if;
  if has_version then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where version in ('20261129140000', '20261129155026')
    $sql$;
  end if;
end;
$forget_groundwork_version$;
