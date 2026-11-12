-- Field check. Apply on qcw-staging only, after
-- 20261102180000_photo_spots.sql, using docs/staging-field-check-runbook.md.
-- Do not apply to qcw-production (uagcaktdfuydmthawjig) until Eric approves.
-- This file does not insert an admin email. The staging seed is
-- scripts/staging/seed-admin.sql. See docs/admin-field-check-plan.md.
--
-- Apply to staging only after that plan is approved. Apply to production
-- only with Eric's separate approval. This file does not insert an admin
-- email, does not grant the plant-photos uploader, and does not change
-- storage policies or photo_spots.
--
-- field_admin is a private schema. Do not add it to the API exposed schemas.

-- Future objects in this schema start with no API grants. Postgres still
-- grants execute on a new function to PUBLIC unless a default ACL says
-- otherwise, so each function below is revoked again after it is created.

create schema if not exists field_admin;

revoke all on schema field_admin from public;
grant usage on schema field_admin to postgres;

comment on schema field_admin is
  'Private field-check admin list, confirmations, and audit. Not an exposed API schema.';

alter default privileges for role postgres in schema field_admin
  revoke all on tables from public, anon, authenticated, service_role;

alter default privileges for role postgres in schema field_admin
  revoke execute on functions from public, anon, authenticated, service_role;

-- Allow-list. Empty on purpose. Eric's email is a later approved insert,
-- not a value in this draft.

create table field_admin.admin_emails (
  email text primary key,
  display_name text not null default '',
  created_at timestamptz not null default pg_catalog.now(),
  constraint admin_emails_shape check (
    email = lower(email)
    and position('@' in email) > 1
    and length(email) <= 320
    and length(pg_catalog.btrim(display_name)) <= 80
  )
);

create table field_admin.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default pg_catalog.now()
);

create table field_admin.spot_state (
  location_id text primary key references public.plant_locations (id) on delete cascade,
  confirmed_at timestamptz,
  confirmed_by uuid,
  updated_at timestamptz not null default pg_catalog.now(),
  constraint spot_state_confirmed_pair check (
    (confirmed_at is null and confirmed_by is null)
    or (confirmed_at is not null and confirmed_by is not null)
  )
);

create table field_admin.location_audit (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  location_id text not null,
  plant_id text not null,
  action text not null,
  old_lat numeric(10, 6) not null,
  old_lon numeric(10, 6) not null,
  new_lat numeric(10, 6) not null,
  new_lon numeric(10, 6) not null,
  old_confirmed boolean not null,
  new_confirmed boolean not null,
  distance_m numeric(12, 1) not null,
  -- drag: the map was panned under the center pin. Last method wins.
  source text,
  actor_id uuid not null,
  actor_email text not null,
  actor_display_name text not null,
  client_request_id uuid not null,
  undo_of_request_id uuid,
  created_at timestamptz not null default pg_catalog.now(),
  constraint location_audit_action check (action in ('move', 'confirm', 'undo')),
  constraint location_audit_email check (position('@' in actor_email) > 1),
  constraint location_audit_request_id unique (client_request_id),
  constraint location_audit_distance check (distance_m >= 0),
  constraint location_audit_source check (
    (action = 'move' and source in ('drag', 'arrows', 'gps'))
    or (action in ('confirm', 'undo') and source is null)
  ),
  constraint location_audit_bounds check (
    old_lat between -90 and 90
    and new_lat between -90 and 90
    and old_lon between -180 and 180
    and new_lon between -180 and 180
  )
);

create index location_audit_location_created_idx
  on field_admin.location_audit (location_id, created_at desc);

comment on table field_admin.location_audit is
  'Append-only field-check trail. No API grant. Do not log these rows.';

alter table field_admin.admin_emails enable row level security;
alter table field_admin.admin_emails force row level security;
alter table field_admin.admins enable row level security;
alter table field_admin.admins force row level security;
alter table field_admin.spot_state enable row level security;
alter table field_admin.spot_state force row level security;
alter table field_admin.location_audit enable row level security;
alter table field_admin.location_audit force row level security;

revoke all on all tables in schema field_admin from public, anon, authenticated, service_role;

-- The authenticated wrapper needs to resolve functions in this schema.
-- It has no table privileges here. Do not grant usage to anon.

grant usage on schema field_admin to authenticated;

alter table public.catalog_settings
  add column if not exists catalog_revision bigint not null default 1;

comment on column public.catalog_settings.catalog_revision is
  'Increments when a published spot coordinate changes. Public integer. Not an audit key.';

grant select (catalog_revision) on table public.catalog_settings to anon, authenticated;

-- Coordinate edits still unpublish a spot, unless the field-check RPC has
-- set this transaction-local value. The importer does not set it.

create or replace function public.plant_locations_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if tg_op = 'UPDATE'
     and (new.lat is distinct from old.lat or new.lon is distinct from old.lon)
     and coalesce(current_setting('field_admin.preserve_approval', true), '') is distinct from 'on' then
    new.owner_ok_at := null;
    new.owner_ok_by := null;
    if old.status = 'approved' then
      new.status := 'pending';
    end if;
  end if;
  if new.owner_ok_at is not null and new.owner_ok_at > now() then
    raise exception 'owner_ok_at must not be in the future';
  end if;
  return new;
end;
$function$;

create or replace function field_admin.admin_emails_normalize()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.email := lower(pg_catalog.btrim(new.email));
  return new;
end;
$function$;

create trigger field_admin_admin_emails_normalize
  before insert or update of email on field_admin.admin_emails
  for each row
  execute function field_admin.admin_emails_normalize();

-- Matches the allow-list to auth users. Runs as postgres (bypassrls) because
-- the auth service inserts the user and cannot write field_admin itself.
-- Deleting an allow-list row does not remove an admins row.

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
  return new;
end;
$function$;

create trigger field_admin_grant_on_email
  after insert or update of email on field_admin.admin_emails
  for each row
  execute function field_admin.grant_matching_admins();

create trigger field_admin_grant_on_user
  after insert or update of email on auth.users
  for each row
  execute function field_admin.grant_matching_admins();

create or replace function field_admin.meters_between(
  lat1 numeric,
  lon1 numeric,
  lat2 numeric,
  lon2 numeric
)
returns numeric
language sql
immutable
security invoker
set search_path = ''
as $function$
  select (
    2 * 6371000 * pg_catalog.asin(
      case
        when pg_catalog.sqrt(
          pg_catalog.power(pg_catalog.sin(pg_catalog.radians((lat2 - lat1)::float8) / 2), 2)
          + pg_catalog.cos(pg_catalog.radians(lat1::float8))
            * pg_catalog.cos(pg_catalog.radians(lat2::float8))
            * pg_catalog.power(pg_catalog.sin(pg_catalog.radians((lon2 - lon1)::float8) / 2), 2)
        ) > 1 then 1::float8
        else pg_catalog.sqrt(
          pg_catalog.power(pg_catalog.sin(pg_catalog.radians((lat2 - lat1)::float8) / 2), 2)
          + pg_catalog.cos(pg_catalog.radians(lat1::float8))
            * pg_catalog.cos(pg_catalog.radians(lat2::float8))
            * pg_catalog.power(pg_catalog.sin(pg_catalog.radians((lon2 - lon1)::float8) / 2), 2)
        )
      end
    )
  )::numeric;
$function$;

create or replace function field_admin.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from field_admin.admins
    where user_id = auth.uid()
  );
$function$;

create or replace function field_admin.actor()
returns table (user_id uuid, email text, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_id uuid := auth.uid();
  v_email text;
  v_name text;
begin
  if v_id is null or not exists (select 1 from field_admin.admins where admins.user_id = v_id) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select lower(pg_catalog.btrim(users.email)) into v_email
  from auth.users as users
  where users.id = v_id;
  if v_email is null or position('@' in v_email) < 2 then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select coalesce(nullif(pg_catalog.btrim(admins.display_name), ''), 'Team member')
    into v_name
  from field_admin.admins as admins
  where admins.user_id = v_id;
  user_id := v_id;
  email := v_email;
  display_name := coalesce(v_name, 'Team member');
  return next;
end;
$function$;

create or replace function field_admin.on_public_map(p_location_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.plant_locations as loc
    where loc.id = p_location_id
      and loc.status = 'approved'
      and (
        loc.private_yard = false
        or coalesce(
          (select settings.yard_spots_publishable from public.catalog_settings as settings where settings.id = 1),
          false
        )
      )
  );
$function$;

create or replace function field_admin.bump_revision()
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_revision bigint;
begin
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


create or replace function field_admin.round6(p_value numeric)
returns numeric(10, 6)
language plpgsql
immutable
security invoker
set search_path = ''
as $function$
declare
  v_rounded numeric(10, 6);
begin
  if p_value is null then
    raise exception 'bad_coordinate' using errcode = '23514';
  end if;
  begin
    v_rounded := round(p_value, 6);
  exception
    when numeric_value_out_of_range then
      raise exception 'bad_coordinate' using errcode = '23514';
  end;
  if v_rounded < -180 or v_rounded > 180 then
    raise exception 'bad_coordinate' using errcode = '23514';
  end if;
  return v_rounded;
end;
$function$;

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
    and (state.confirmed_at is not null or latest.created_at is not null);
end;
$function$;

-- Public wrappers are security invoker. The privileged body stays in
-- field_admin, which is not an exposed schema. Argument names are the API.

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
$function$;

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
    location_id,
    lat,
    lon,
    base_lat,
    base_lon,
    request_id,
    source,
    coalesce(allow_far, false)
  );
$function$;

create or replace function public.admin_confirm_spot(
  location_id text,
  base_lat numeric,
  base_lon numeric,
  request_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select field_admin.confirm_spot(location_id, base_lat, base_lon, request_id);
$function$;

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
$function$;

create or replace function public.admin_spot_checks(location_ids text[])
returns table (
  location_id text,
  confirmed_at timestamptz,
  last_checked_at timestamptz,
  last_checked_by text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    checks.location_id,
    checks.confirmed_at,
    checks.last_checked_at,
    checks.last_checked_by
  from field_admin.spot_checks(location_ids) as checks;
$function$;

revoke all on function field_admin.admin_emails_normalize() from public, anon, authenticated, service_role;
revoke all on function field_admin.grant_matching_admins() from public, anon, authenticated, service_role;
revoke all on function field_admin.meters_between(numeric, numeric, numeric, numeric) from public, anon, authenticated, service_role;
revoke all on function field_admin.round6(numeric) from public, anon, authenticated, service_role;
revoke all on function field_admin.actor() from public, anon, authenticated, service_role;
revoke all on function field_admin.on_public_map(text) from public, anon, authenticated, service_role;
revoke all on function field_admin.bump_revision() from public, anon, authenticated, service_role;

revoke all on function field_admin.is_admin() from public, anon, authenticated, service_role;
revoke all on function field_admin.move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean) from public, anon, authenticated, service_role;
revoke all on function field_admin.confirm_spot(text, numeric, numeric, uuid) from public, anon, authenticated, service_role;
revoke all on function field_admin.undo_spot(text, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function field_admin.spot_checks(text[]) from public, anon, authenticated, service_role;

grant execute on function field_admin.is_admin() to authenticated;
grant execute on function field_admin.move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean) to authenticated;
grant execute on function field_admin.confirm_spot(text, numeric, numeric, uuid) to authenticated;
grant execute on function field_admin.undo_spot(text, uuid, uuid) to authenticated;
grant execute on function field_admin.spot_checks(text[]) to authenticated;

revoke all on function public.admin_am_i_admin() from public, anon, authenticated, service_role;
revoke all on function public.admin_move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.admin_confirm_spot(text, numeric, numeric, uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin_undo_spot(text, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin_spot_checks(text[]) from public, anon, authenticated, service_role;

grant execute on function public.admin_am_i_admin() to authenticated;
grant execute on function public.admin_move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean) to authenticated;
grant execute on function public.admin_confirm_spot(text, numeric, numeric, uuid) to authenticated;
grant execute on function public.admin_undo_spot(text, uuid, uuid) to authenticated;
grant execute on function public.admin_spot_checks(text[]) to authenticated;

-- Owner execute stays after the revokes above. The security definer bodies
-- call the private helpers as postgres.
grant execute on all functions in schema field_admin to postgres;

-- The auth service fires the user trigger. It can execute that function and
-- cannot read the tables.

grant usage on schema field_admin to supabase_auth_admin;
grant execute on function field_admin.grant_matching_admins() to supabase_auth_admin;
