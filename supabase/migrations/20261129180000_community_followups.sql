-- Follow-ups after 20261129140000_community_groundwork.sql. That file is
-- already applied on qcw-staging. Do not edit it. Do not apply this file
-- to qcw-production (uagcaktdfuydmthawjig) until Eric approves.
-- See docs/prod-migration-plan.md.

-- The backup table holds the pre-community policies and function bodies.
-- It stays deny-all: row security is forced and there are no policies,
-- so a normal role cannot read it. The owner still can, which is how the
-- undo script restores those definitions.

alter table field_admin.community_groundwork_backup enable row level security;
alter table field_admin.community_groundwork_backup force row level security;
revoke all on table field_admin.community_groundwork_backup from public, anon, authenticated, service_role;

-- One index per community_id foreign key. A covering index has those
-- columns, in that order, as its leading columns. The existing unique
-- (id, community_id) keys and photos_location_id_idx do not qualify:
-- community_id is not their leading column, and the two-column photo
-- keys are not a prefix of (location_id) or (plant_id, file).

create index if not exists plants_community_id_idx
  on public.plants (community_id);

create index if not exists plant_locations_community_id_idx
  on public.plant_locations (community_id);

create index if not exists plant_locations_plant_community_idx
  on public.plant_locations (plant_id, community_id);

create index if not exists photos_community_id_idx
  on public.photos (community_id);

create index if not exists photos_plant_community_idx
  on public.photos (plant_id, community_id);

create index if not exists photos_location_community_idx
  on public.photos (location_id, community_id);

create index if not exists location_audit_community_id_idx
  on field_admin.location_audit (community_id);

create index if not exists admin_communities_community_id_idx
  on field_admin.admin_communities (community_id);

do $catalog_releases_index$
begin
  if to_regclass('public.catalog_releases') is not null then
    execute $sql$
      create index if not exists catalog_releases_community_id_idx
        on public.catalog_releases (community_id)
    $sql$;
  end if;
end;
$catalog_releases_index$;

-- photo_spots stays security_invoker = false on purpose. Do not switch it.
-- Anon has no select grant on the private columns of photos or
-- plant_locations (location_id on the photo row, private notes, owner
-- consent, pending spots). A security-invoker view would hide every row
-- from anon, or would require those grants. This definer view reads the
-- base tables as its owner and then exposes only photo_id, plant_id, and
-- location_id. Its filters guarantee an approved spot, the same plant on
-- the photo and the spot, the same community on both, and the quail-creek
-- community on both. A pending spot, a private-yard spot while yard spots
-- are unpublished, and any other community never appear.

comment on view public.photo_spots is
  'Definer view on purpose. Anon cannot read private photo or spot columns. Exposes only photo_id, plant_id, and location_id for approved quail-creek spots whose photo and spot name the same plant and the same community.';
