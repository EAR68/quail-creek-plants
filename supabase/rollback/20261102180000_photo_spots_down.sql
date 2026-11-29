-- Undo 20261102180000_photo_spots.sql. Safe to run more than once.
-- Drops the view, the location index, and photos.location_id. The test
-- fixture's production-like base has none of those. A production database
-- that already had the view before this project would lose that view too;
-- take the backup named in docs/prod-migration-plan.md before undoing.

drop view if exists public.photo_spots;
drop index if exists public.photos_location_id_idx;
alter table if exists public.photos drop column if exists location_id;

do $forget_photo_spots_version$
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
      where name = '20261102180000_photo_spots'
    $sql$;
  end if;
  if has_version then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where version = '20261102180000'
    $sql$;
  end if;
end;
$forget_photo_spots_version$;
