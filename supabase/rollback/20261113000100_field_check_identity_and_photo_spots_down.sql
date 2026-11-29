-- Undo 20261113000100_field_check_identity_and_photo_spots.sql.
-- Safe to run more than once. Restores the migration-2 public wrappers
-- when field_admin is still present. Does not drop the schema; that is
-- the migration-2 undo. No-op when field_admin is already gone.

do $restore_m2_wrappers$
begin
  if to_regnamespace('field_admin') is null then
    return;
  end if;
  execute 'drop function if exists field_admin.am_i_admin()';
  execute $am_i_admin$
    create or replace function public.admin_am_i_admin()
    returns jsonb
    language sql
    stable
    security invoker
    set search_path = ''
    as $function$
      select case
        when field_admin.is_admin() then pg_catalog.jsonb_build_object(
          'admin', true,
          'display_name', coalesce(
            nullif(pg_catalog.btrim((
              select admins.display_name
              from field_admin.admins as admins
              where admins.user_id = auth.uid()
            )), ''),
            'Eric'
          )
        )
        else pg_catalog.jsonb_build_object('admin', false)
      end;
    $function$
  $am_i_admin$;
  execute $move$
    create or replace function public.admin_move_spot(
      location_id text,
      lat numeric,
      lon numeric,
      base_lat numeric,
      base_lon numeric,
      request_id uuid,
      source text,
      allow_far boolean default false
    )
    returns jsonb
    language sql
    security invoker
    set search_path = ''
    as $function$
      select field_admin.move_spot(
        location_id, lat, lon, base_lat, base_lon, request_id, source, coalesce(allow_far, false)
      );
    $function$
  $move$;
  execute $undo$
    create or replace function public.admin_undo_spot(
      location_id text,
      request_id uuid,
      undo_of uuid
    )
    returns jsonb
    language sql
    security invoker
    set search_path = ''
    as $function$
      select field_admin.undo_spot(location_id, request_id, undo_of);
    $function$
  $undo$;
end;
$restore_m2_wrappers$;

-- apply_migration stores an apply-time version. Delete by the file stem
-- when name exists, and by the filename version otherwise.
do $forget_identity_version$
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
      where name = '20261113000100_field_check_identity_and_photo_spots'
    $sql$;
  end if;
  if has_version then
    execute $sql$
      delete from supabase_migrations.schema_migrations
      where version = '20261113000100'
    $sql$;
  end if;
end;
$forget_identity_version$;
