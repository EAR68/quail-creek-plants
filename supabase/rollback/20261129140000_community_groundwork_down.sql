-- Undo 20261129140000_community_groundwork.sql. Do not run this until Eric
-- asks for it. It restores the policies, photo_spots view, and field_admin
-- functions saved when that migration ran, then drops the community columns
-- and tables. It does not change catalog rows.

do $restore_functions$
declare
  rec record;
begin
  if to_regclass('field_admin.community_groundwork_backup') is null then
    raise exception 'community groundwork backup is missing';
  end if;

  drop trigger if exists field_admin_stamp_audit_community on field_admin.location_audit;

  for rec in
    select detail->>'definition' as definition
    from field_admin.community_groundwork_backup
    where kind = 'function'
    order by id
  loop
    execute rec.definition;
  end loop;
end;
$restore_functions$;

drop function if exists field_admin.bump_revision(text);
drop function if exists field_admin.require_spot_admin(text);
drop function if exists field_admin.stamp_audit_community();

do $restore_policies$
declare
  rec record;
  roles_sql text;
begin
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

alter table public.photos drop constraint if exists photos_location_community_fk;
alter table public.photos drop constraint if exists photos_plant_community_fk;
alter table public.photos drop constraint if exists photos_community_id_prefix;
alter table public.photos drop column if exists community_id;

alter table public.plant_locations drop constraint if exists plant_locations_plant_community_fk;
alter table public.plant_locations drop constraint if exists plant_locations_community_id_prefix;
alter table public.plant_locations drop constraint if exists plant_locations_id_community_key;
alter table public.plant_locations drop column if exists community_id;

alter table public.plants drop constraint if exists plants_community_id_prefix;
alter table public.plants drop constraint if exists plants_id_community_key;
alter table public.plants drop column if exists community_id;

alter table field_admin.location_audit drop column if exists community_id;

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
