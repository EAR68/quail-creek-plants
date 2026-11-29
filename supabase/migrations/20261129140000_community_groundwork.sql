-- Multi-community groundwork. Do not apply this file. Eric applies it to
-- qcw-staging only after a separate approval. Do not apply it to
-- qcw-production (uagcaktdfuydmthawjig). Do not edit the three earlier
-- field-check migrations.
--
-- Public admin_* signatures and return shapes stay the same. Anon column
-- grants stay column-specific, so community_id is not part of the public
-- REST shape. catalog_settings stays the single id = 1 row.

create table public.communities (
  id text primary key,
  name text not null,
  created_at timestamptz not null default pg_catalog.now(),
  constraint communities_id_shape check (
    id = lower(id)
    and id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  )
);

insert into public.communities (id, name) values ('quail-creek', 'Quail Creek');

alter table public.communities enable row level security;
alter table public.communities force row level security;
revoke all on table public.communities from public, anon, authenticated, service_role;

comment on table public.communities is
  'Community slugs. Quail Creek is the only public catalog until a later app.';

-- Saved so supabase/rollback/20261129140000_community_groundwork_down.sql
-- can put the previous policies, view, and functions back.

create table field_admin.community_groundwork_backup (
  id integer generated always as identity primary key,
  kind text not null,
  object_name text not null,
  detail jsonb not null,
  constraint community_groundwork_backup_kind check (kind in ('policy', 'view', 'function'))
);

revoke all on table field_admin.community_groundwork_backup from public, anon, authenticated, service_role;

insert into field_admin.community_groundwork_backup (kind, object_name, detail)
select
  'policy',
  nsp.nspname || '.' || rel.relname || '.' || pol.polname,
  pg_catalog.jsonb_build_object(
    'schema', nsp.nspname,
    'table', rel.relname,
    'name', pol.polname,
    'roles', coalesce((
      select pg_catalog.jsonb_agg(rol.rolname order by rol.rolname)
      from pg_catalog.pg_roles as rol
      where rol.oid = any (pol.polroles)
    ), '[]'::jsonb),
    'qual', pg_catalog.pg_get_expr(pol.polqual, pol.polrelid)
  )
from pg_catalog.pg_policy as pol
join pg_catalog.pg_class as rel on rel.oid = pol.polrelid
join pg_catalog.pg_namespace as nsp on nsp.oid = rel.relnamespace
where nsp.nspname = 'public'
  and rel.relname in ('plants', 'photos', 'plant_locations')
  and pol.polcmd = 'r';

insert into field_admin.community_groundwork_backup (kind, object_name, detail)
select
  'view',
  'public.photo_spots',
  pg_catalog.jsonb_build_object(
    'definition', pg_catalog.pg_get_viewdef('public.photo_spots'::regclass, true)
  )
where to_regclass('public.photo_spots') is not null;

insert into field_admin.community_groundwork_backup (kind, object_name, detail)
select
  'function',
  functions.oid::regprocedure::text,
  pg_catalog.jsonb_build_object('definition', pg_catalog.pg_get_functiondef(functions.oid))
from pg_catalog.pg_proc as functions
join pg_catalog.pg_namespace as nsp on nsp.oid = functions.pronamespace
where nsp.nspname = 'field_admin'
  and functions.proname in (
    'bump_revision',
    'grant_matching_admins',
    'move_spot',
    'confirm_spot',
    'undo_spot',
    'spot_checks'
  );

alter table public.plants
  add column community_id text not null default 'quail-creek' references public.communities (id);

alter table public.plants
  add constraint plants_id_community_key unique (id, community_id);

alter table public.plants
  add constraint plants_community_id_prefix check (
    community_id = 'quail-creek'
    or pg_catalog.starts_with(id, community_id || '--')
  );

alter table public.plant_locations
  add column community_id text not null default 'quail-creek' references public.communities (id);

alter table public.plant_locations
  add constraint plant_locations_id_community_key unique (id, community_id);

alter table public.plant_locations
  add constraint plant_locations_plant_community_fk
  foreign key (plant_id, community_id)
  references public.plants (id, community_id)
  on delete cascade;

alter table public.plant_locations
  add constraint plant_locations_community_id_prefix check (
    community_id = 'quail-creek'
    or pg_catalog.starts_with(id, community_id || '--')
  );

alter table public.photos
  add column community_id text not null default 'quail-creek' references public.communities (id);

alter table public.photos
  add constraint photos_plant_community_fk
  foreign key (plant_id, community_id)
  references public.plants (id, community_id)
  on delete cascade;

alter table public.photos
  add constraint photos_location_community_fk
  foreign key (location_id, community_id)
  references public.plant_locations (id, community_id)
  on delete set null (location_id);

-- photos.id is a uuid. It is already globally unique and cannot carry a
-- community prefix, so there is no photos_community_id_prefix check and no
-- cast to text. A photo stays in one community through the composite
-- foreign keys above. Plants and plant_locations keep their text prefix checks.

alter table field_admin.location_audit
  add column community_id text not null default 'quail-creek' references public.communities (id);

do $catalog_releases$
begin
  if to_regclass('public.catalog_releases') is not null then
    execute $sql$
      alter table public.catalog_releases
        add column if not exists community_id text not null default 'quail-creek'
        references public.communities (id)
    $sql$;
  end if;
end;
$catalog_releases$;

-- Record the spot's community when the audit row is written, not the column default.

create or replace function field_admin.stamp_audit_community()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_community text;
begin
  select loc.community_id
    into v_community
  from public.plant_locations as loc
  where loc.id = new.location_id;
  if v_community is not null then
    new.community_id := v_community;
  end if;
  return new;
end;
$function$;

drop trigger if exists field_admin_stamp_audit_community on field_admin.location_audit;

create trigger field_admin_stamp_audit_community
  before insert on field_admin.location_audit
  for each row
  execute function field_admin.stamp_audit_community();

revoke all on function field_admin.stamp_audit_community() from public, anon, authenticated, service_role;

create table field_admin.admin_communities (
  user_id uuid not null references field_admin.admins (user_id) on delete cascade,
  community_id text not null references public.communities (id),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, community_id)
);

alter table field_admin.admin_communities enable row level security;
alter table field_admin.admin_communities force row level security;
revoke all on table field_admin.admin_communities from public, anon, authenticated, service_role;

insert into field_admin.admin_communities (user_id, community_id)
select admins.user_id, 'quail-creek'
from field_admin.admins as admins
on conflict do nothing;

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

create or replace function field_admin.require_spot_admin(p_location_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_community text;
begin
  select loc.community_id
    into v_community
  from public.plant_locations as loc
  where loc.id = p_location_id;
  if v_community is null then
    return;
  end if;
  if not exists (
    select 1
    from field_admin.admin_communities as membership
    where membership.user_id = auth.uid()
      and membership.community_id = v_community
  ) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end;
$function$;

revoke all on function field_admin.require_spot_admin(text) from public, anon, authenticated, service_role;

-- catalog_settings stays one row. A non-Quail-Creek argument does not bump.

drop function field_admin.bump_revision();

create function field_admin.bump_revision(p_community text default 'quail-creek')
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_revision bigint;
begin
  if p_community is distinct from 'quail-creek' then
    select settings.catalog_revision
      into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    if v_revision is null then
      raise exception 'revision_missing' using errcode = 'P0001';
    end if;
    return v_revision;
  end if;

  update public.catalog_settings
  set catalog_revision = catalog_revision + 1
  where id = 1
  returning catalog_revision into v_revision;
  if v_revision is null then
    raise exception 'revision_missing' using errcode = 'P0001';
  end if;
  return v_revision;
end;
$function$;

revoke all on function field_admin.bump_revision(text) from public, anon, authenticated, service_role;

-- Add the community filter to whatever public read policies already exist.
-- Permissive policies are OR, so the old policy is replaced, not left beside a new one.

do $rewrite$
declare
  rec record;
  roles_sql text;
  using_sql text;
begin
  for rec in
    select
      nsp.nspname as schema_name,
      rel.relname as table_name,
      pol.polname as policy_name,
      pg_catalog.pg_get_expr(pol.polqual, pol.polrelid) as qual,
      pol.polroles as role_oids
    from pg_catalog.pg_policy as pol
    join pg_catalog.pg_class as rel on rel.oid = pol.polrelid
    join pg_catalog.pg_namespace as nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname in ('plants', 'photos', 'plant_locations')
      and pol.polcmd = 'r'
  loop
    select pg_catalog.string_agg(quote_ident(rol.rolname), ', ' order by rol.rolname)
      into roles_sql
    from pg_catalog.pg_roles as rol
    where rol.oid = any (rec.role_oids);

    if roles_sql is null or roles_sql = '' then
      roles_sql := 'public';
    end if;

    using_sql := '(' || rec.qual || ') and (community_id = ''quail-creek'')';
    execute format('drop policy %I on public.%I', rec.policy_name, rec.table_name);
    execute format(
      'create policy %I on public.%I for select to %s using (%s)',
      rec.policy_name,
      rec.table_name,
      roles_sql,
      using_sql
    );
  end loop;
end;
$rewrite$;

create or replace view public.photo_spots
with (security_invoker = false) as
select photos.id as photo_id, photos.plant_id, photos.location_id
from public.photos
join public.plant_locations
  on plant_locations.id = photos.location_id
 and plant_locations.plant_id = photos.plant_id
 and plant_locations.community_id = photos.community_id
where plant_locations.status = 'approved'
  and plant_locations.community_id = 'quail-creek'
  and photos.community_id = 'quail-creek'
  and (
    plant_locations.private_yard = false
    or coalesce((select catalog_settings.yard_spots_publishable from public.catalog_settings), false)
  );

revoke all on table public.photo_spots from public, anon, authenticated;
grant select on table public.photo_spots to anon, authenticated;

create or replace function field_admin.move_spot(
  p_location_id text,
  p_lat numeric,
  p_lon numeric,
  p_base_lat numeric,
  p_base_lon numeric,
  p_request_id uuid,
  p_source text,
  p_allow_far boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_email text;
  v_name text;
  v_plant_id text;
  v_old_lat numeric(10, 6);
  v_old_lon numeric(10, 6);
  v_new_lat numeric(10, 6);
  v_new_lon numeric(10, 6);
  v_base_lat numeric(10, 6);
  v_base_lon numeric(10, 6);
  v_confirmed boolean;
  v_meters numeric;
  v_distance numeric(12, 1);
  v_revision bigint;
  v_confirmed_at timestamptz;
  v_prior field_admin.location_audit%rowtype;
  v_raced boolean := false;
begin
  select actor.user_id, actor.email, actor.display_name
    into v_actor, v_email, v_name
  from field_admin.actor() as actor;

  if p_request_id is null or p_location_id is null or length(pg_catalog.btrim(p_location_id)) = 0 then
    raise exception 'bad_request' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('drag', 'arrows', 'gps') then
    raise exception 'bad_source' using errcode = '22023';
  end if;

  v_new_lat := field_admin.round6(p_lat);
  v_new_lon := field_admin.round6(p_lon);
  v_base_lat := field_admin.round6(p_base_lat);
  v_base_lon := field_admin.round6(p_base_lon);
  if v_new_lat < -90 or v_new_lat > 90 or v_base_lat < -90 or v_base_lat > 90 then
    raise exception 'bad_coordinate' using errcode = '23514';
  end if;

  select prior.*
    into v_prior
  from field_admin.location_audit as prior
  where prior.client_request_id = p_request_id;

  if v_prior.id is not null then
    if v_prior.actor_id is distinct from v_actor
       or v_prior.location_id is distinct from p_location_id
       or v_prior.action is distinct from 'move'
       or v_prior.new_lat is distinct from v_new_lat
       or v_prior.new_lon is distinct from v_new_lon
       or v_prior.source is distinct from p_source then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'lat', v_prior.new_lat,
      'lon', v_prior.new_lon,
      'revision', v_revision,
      'confirmed_at', v_prior.created_at
    );
  end if;

  select loc.plant_id, loc.lat, loc.lon
    into v_plant_id, v_old_lat, v_old_lon
  from public.plant_locations as loc
  where loc.id = p_location_id
  for update;

  if v_plant_id is null then
    raise exception 'spot_not_found' using errcode = 'P0002';
  end if;
  perform field_admin.require_spot_admin(p_location_id);
  if not field_admin.on_public_map(p_location_id) then
    raise exception 'not_on_map' using errcode = '42501';
  end if;
  if v_base_lat is distinct from v_old_lat or v_base_lon is distinct from v_old_lon then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;
  if v_new_lat = v_old_lat and v_new_lon = v_old_lon then
    raise exception 'no_change' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.plant_locations as other
    where other.plant_id = v_plant_id
      and other.lat = v_new_lat
      and other.lon = v_new_lon
      and other.id <> p_location_id
  ) then
    raise exception 'same_plant_overlap' using errcode = '23505';
  end if;

  v_meters := field_admin.meters_between(v_old_lat, v_old_lon, v_new_lat, v_new_lon);
  v_distance := round(v_meters, 1);
  if v_meters > 50 and coalesce(p_allow_far, false) = false then
    raise exception 'too_far' using errcode = 'P0001';
  end if;

  select state.confirmed_at is not null
    into v_confirmed
  from field_admin.spot_state as state
  where state.location_id = p_location_id;
  v_confirmed := coalesce(v_confirmed, false);

  begin
    insert into field_admin.location_audit (
      location_id, plant_id, action,
      old_lat, old_lon, new_lat, new_lon,
      old_confirmed, new_confirmed,
      distance_m, source,
      actor_id, actor_email, actor_display_name,
      client_request_id
    ) values (
      p_location_id, v_plant_id, 'move',
      v_old_lat, v_old_lon, v_new_lat, v_new_lon,
      v_confirmed, true,
      v_distance, p_source,
      v_actor, v_email, v_name,
      p_request_id
    );

    perform set_config('field_admin.preserve_approval', 'on', true);

    update public.plant_locations
    set lat = v_new_lat,
        lon = v_new_lon,
        updated_at = pg_catalog.now()
    where id = p_location_id;
  exception
    when unique_violation then
      if position('location_audit_request_id' in sqlerrm) = 0 then
        raise exception 'same_plant_overlap' using errcode = '23505';
      end if;
      select prior.*
        into v_prior
      from field_admin.location_audit as prior
      where prior.client_request_id = p_request_id;
      if v_prior.id is null
         or v_prior.actor_id is distinct from v_actor
         or v_prior.location_id is distinct from p_location_id
         or v_prior.action is distinct from 'move'
         or v_prior.new_lat is distinct from v_new_lat
         or v_prior.new_lon is distinct from v_new_lon
         or v_prior.source is distinct from p_source then
        raise exception 'request_mismatch' using errcode = 'P0001';
      end if;
      v_raced := true;
  end;

  if v_raced then
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'lat', v_prior.new_lat,
      'lon', v_prior.new_lon,
      'revision', v_revision,
      'confirmed_at', v_prior.created_at
    );
  end if;

  v_confirmed_at := pg_catalog.now();
  insert into field_admin.spot_state (location_id, confirmed_at, confirmed_by, updated_at)
  values (p_location_id, v_confirmed_at, v_actor, v_confirmed_at)
  on conflict (location_id) do update
    set confirmed_at = excluded.confirmed_at,
        confirmed_by = excluded.confirmed_by,
        updated_at = excluded.updated_at;

  v_revision := field_admin.bump_revision();

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'replayed', false,
    'location_id', p_location_id,
    'lat', v_new_lat,
    'lon', v_new_lon,
    'revision', v_revision,
    'confirmed_at', v_confirmed_at
  );
end;
$function$;

create or replace function field_admin.confirm_spot(
  p_location_id text,
  p_base_lat numeric,
  p_base_lon numeric,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_email text;
  v_name text;
  v_plant_id text;
  v_lat numeric(10, 6);
  v_lon numeric(10, 6);
  v_base_lat numeric(10, 6);
  v_base_lon numeric(10, 6);
  v_confirmed boolean;
  v_confirmed_at timestamptz;
  v_prior field_admin.location_audit%rowtype;
begin
  select actor.user_id, actor.email, actor.display_name
    into v_actor, v_email, v_name
  from field_admin.actor() as actor;

  if p_request_id is null or p_location_id is null or length(pg_catalog.btrim(p_location_id)) = 0 then
    raise exception 'bad_request' using errcode = '22023';
  end if;

  v_base_lat := field_admin.round6(p_base_lat);
  v_base_lon := field_admin.round6(p_base_lon);
  if v_base_lat < -90 or v_base_lat > 90 then
    raise exception 'bad_coordinate' using errcode = '23514';
  end if;

  select prior.*
    into v_prior
  from field_admin.location_audit as prior
  where prior.client_request_id = p_request_id;

  if v_prior.id is not null then
    if v_prior.actor_id is distinct from v_actor
       or v_prior.location_id is distinct from p_location_id
       or v_prior.action is distinct from 'confirm'
       or v_prior.new_lat is distinct from v_base_lat
       or v_prior.new_lon is distinct from v_base_lon then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'lat', v_prior.new_lat,
      'lon', v_prior.new_lon,
      'confirmed_at', v_prior.created_at
    );
  end if;

  select loc.plant_id, loc.lat, loc.lon
    into v_plant_id, v_lat, v_lon
  from public.plant_locations as loc
  where loc.id = p_location_id
  for update;

  if v_plant_id is null then
    raise exception 'spot_not_found' using errcode = 'P0002';
  end if;
  perform field_admin.require_spot_admin(p_location_id);
  if not field_admin.on_public_map(p_location_id) then
    raise exception 'not_on_map' using errcode = '42501';
  end if;
  if v_base_lat is distinct from v_lat or v_base_lon is distinct from v_lon then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;

  select state.confirmed_at is not null
    into v_confirmed
  from field_admin.spot_state as state
  where state.location_id = p_location_id;
  v_confirmed := coalesce(v_confirmed, false);

  v_confirmed_at := pg_catalog.now();
  begin
    insert into field_admin.location_audit (
      location_id, plant_id, action,
      old_lat, old_lon, new_lat, new_lon,
      old_confirmed, new_confirmed,
      distance_m, source,
      actor_id, actor_email, actor_display_name,
      client_request_id
    ) values (
      p_location_id, v_plant_id, 'confirm',
      v_lat, v_lon, v_lat, v_lon,
      v_confirmed, true,
      0, null,
      v_actor, v_email, v_name,
      p_request_id
    );
  exception
    when unique_violation then
      raise exception 'request_mismatch' using errcode = 'P0001';
  end;

  insert into field_admin.spot_state (location_id, confirmed_at, confirmed_by, updated_at)
  values (p_location_id, v_confirmed_at, v_actor, v_confirmed_at)
  on conflict (location_id) do update
    set confirmed_at = excluded.confirmed_at,
        confirmed_by = excluded.confirmed_by,
        updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'replayed', false,
    'location_id', p_location_id,
    'lat', v_lat,
    'lon', v_lon,
    'confirmed_at', v_confirmed_at
  );
end;
$function$;

create or replace function field_admin.undo_spot(
  p_location_id text,
  p_request_id uuid,
  p_undo_of uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_email text;
  v_name text;
  v_plant_id text;
  v_lat numeric(10, 6);
  v_lon numeric(10, 6);
  v_confirmed boolean;
  v_move field_admin.location_audit%rowtype;
  v_prior field_admin.location_audit%rowtype;
  v_revision bigint;
  v_confirmed_at timestamptz;
  v_distance numeric(12, 1);
begin
  select actor.user_id, actor.email, actor.display_name
    into v_actor, v_email, v_name
  from field_admin.actor() as actor;

  if p_request_id is null or p_undo_of is null or p_location_id is null then
    raise exception 'bad_request' using errcode = '22023';
  end if;

  select prior.*
    into v_prior
  from field_admin.location_audit as prior
  where prior.client_request_id = p_request_id;

  if v_prior.id is not null then
    if v_prior.actor_id is distinct from v_actor
       or v_prior.location_id is distinct from p_location_id
       or v_prior.action is distinct from 'undo'
       or v_prior.undo_of_request_id is distinct from p_undo_of then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'lat', v_prior.new_lat,
      'lon', v_prior.new_lon,
      'revision', v_revision,
      'confirmed_at', case when v_prior.new_confirmed then v_prior.created_at else null end
    );
  end if;

  select loc.plant_id, loc.lat, loc.lon
    into v_plant_id, v_lat, v_lon
  from public.plant_locations as loc
  where loc.id = p_location_id
  for update;

  if v_plant_id is null then
    raise exception 'spot_not_found' using errcode = 'P0002';
  end if;
  perform field_admin.require_spot_admin(p_location_id);
  if not field_admin.on_public_map(p_location_id) then
    raise exception 'not_on_map' using errcode = '42501';
  end if;

  select moved.*
    into v_move
  from field_admin.location_audit as moved
  where moved.client_request_id = p_undo_of
    and moved.action = 'move'
    and moved.actor_id = v_actor
    and moved.location_id = p_location_id;

  if v_move.id is null then
    raise exception 'nothing_to_undo' using errcode = 'P0002';
  end if;
  if v_lat is distinct from v_move.new_lat
     or v_lon is distinct from v_move.new_lon
     or v_plant_id is distinct from v_move.plant_id then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;

  select state.confirmed_at is not null
    into v_confirmed
  from field_admin.spot_state as state
  where state.location_id = p_location_id;
  v_confirmed := coalesce(v_confirmed, false);

  if v_confirmed is distinct from v_move.new_confirmed then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.plant_locations as other
    where other.plant_id = v_plant_id
      and other.lat = v_move.old_lat
      and other.lon = v_move.old_lon
      and other.id <> p_location_id
  ) then
    raise exception 'same_plant_overlap' using errcode = '23505';
  end if;

  v_distance := round(field_admin.meters_between(v_lat, v_lon, v_move.old_lat, v_move.old_lon), 1);

  begin
  insert into field_admin.location_audit (
    location_id, plant_id, action,
    old_lat, old_lon, new_lat, new_lon,
    old_confirmed, new_confirmed,
    distance_m, source,
    actor_id, actor_email, actor_display_name,
    client_request_id, undo_of_request_id
  ) values (
    p_location_id, v_plant_id, 'undo',
    v_lat, v_lon, v_move.old_lat, v_move.old_lon,
    v_confirmed, v_move.old_confirmed,
    v_distance, null,
    v_actor, v_email, v_name,
    p_request_id, p_undo_of
  );
  exception
    when unique_violation then
      raise exception 'request_mismatch' using errcode = 'P0001';
  end;

  if v_lat is distinct from v_move.old_lat or v_lon is distinct from v_move.old_lon then
    perform set_config('field_admin.preserve_approval', 'on', true);
    begin
      update public.plant_locations
      set lat = v_move.old_lat,
          lon = v_move.old_lon,
          updated_at = pg_catalog.now()
      where id = p_location_id;
    exception
      when unique_violation then
        raise exception 'same_plant_overlap' using errcode = '23505';
    end;
    v_revision := field_admin.bump_revision();
  end if;

  if v_move.old_confirmed then
    v_confirmed_at := pg_catalog.now();
    insert into field_admin.spot_state (location_id, confirmed_at, confirmed_by, updated_at)
    values (p_location_id, v_confirmed_at, v_actor, v_confirmed_at)
    on conflict (location_id) do update
      set confirmed_at = excluded.confirmed_at,
          confirmed_by = excluded.confirmed_by,
          updated_at = excluded.updated_at;
  else
    v_confirmed_at := null;
    update field_admin.spot_state
    set confirmed_at = null,
        confirmed_by = null,
        updated_at = pg_catalog.now()
    where location_id = p_location_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'replayed', false,
    'location_id', p_location_id,
    'lat', v_move.old_lat,
    'lon', v_move.old_lon,
    'revision', v_revision,
    'confirmed_at', v_confirmed_at
  );
end;
$function$;

create or replace function field_admin.spot_checks(p_ids text[])
returns table (
  location_id text,
  confirmed_at timestamptz,
  last_checked_at timestamptz,
  last_checked_by text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not field_admin.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_ids is null or pg_catalog.cardinality(p_ids) > 200 then
    raise exception 'bad_request' using errcode = '22023';
  end if;

  return query
  select
    loc.id,
    state.confirmed_at,
    latest.created_at,
    coalesce(nullif(pg_catalog.btrim(latest.actor_display_name), ''), 'Team member')
  from public.plant_locations as loc
  left join field_admin.spot_state as state
    on state.location_id = loc.id
  left join lateral (
    select audit.created_at, audit.actor_display_name
    from field_admin.location_audit as audit
    where audit.location_id = loc.id
    order by audit.created_at desc, audit.id desc
    limit 1
  ) as latest on true
  where loc.id = any (p_ids)
    and field_admin.on_public_map(loc.id)
    and exists (
      select 1
      from field_admin.admin_communities as membership
      where membership.user_id = auth.uid()
        and membership.community_id = loc.community_id
    )
    and (state.confirmed_at is not null or latest.created_at is not null);
end;
$function$;

-- Public wrappers are security invoker. The privileged body stays in
-- field_admin, which is not an exposed schema. Argument names are the API.
