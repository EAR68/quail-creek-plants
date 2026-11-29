-- Undo 20261129180000_community_followups.sql. Safe to run more than once.
-- Drops the community_id foreign-key indexes and returns the backup table
-- to the migration-4 state (no forced row security). Does not change
-- catalog rows or the photo_spots definition.

drop index if exists public.plants_community_id_idx;
drop index if exists public.plant_locations_community_id_idx;
drop index if exists public.plant_locations_plant_community_idx;
drop index if exists public.photos_community_id_idx;
drop index if exists public.photos_plant_community_idx;
drop index if exists public.photos_location_community_idx;
drop index if exists field_admin.location_audit_community_id_idx;
drop index if exists field_admin.admin_communities_community_id_idx;
drop index if exists public.catalog_releases_community_id_idx;

do $unshield_backup$
begin
  if to_regclass('field_admin.community_groundwork_backup') is not null then
    execute 'alter table field_admin.community_groundwork_backup no force row level security';
    execute 'alter table field_admin.community_groundwork_backup disable row level security';
  end if;
end;
$unshield_backup$;

do $clear_view_comment$
begin
  if to_regclass('public.photo_spots') is not null then
    execute 'comment on view public.photo_spots is null';
  end if;
end;
$clear_view_comment$;

-- apply_migration stores an apply-time version, not the filename.
-- Staging recorded 20261129163625 for 20261129180000_community_followups.
-- Delete that row by name when the column exists, and also by either version.
-- No-op when the table or those columns are absent.
do $forget_followups_version$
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
      where name = '20261129180000_community_followups'
    $sql$;
  end if;
  if has_version then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where version in ('20261129180000', '20261129163625')
    $sql$;
  end if;
end;
$forget_followups_version$;
