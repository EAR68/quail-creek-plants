-- Add plant here (P2). Storage policies so a field admin can upload and
-- delete only the field_<uuid>.jpg photos this feature creates.
-- No UPDATE policy, so an existing object cannot be overwritten.
-- The Curator's policies are left in place. Bucket size limits (P3) are not set.
-- Apply on staging first. Do not apply to production until that review is done.

do $field_photo_policies$
begin
  if to_regclass('storage.objects') is null then
    raise exception 'storage.objects is missing';
  end if;

  execute 'drop policy if exists field_admin_add_photo_insert on storage.objects';
  execute 'drop policy if exists field_admin_add_photo_select on storage.objects';
  execute 'drop policy if exists field_admin_add_photo_delete on storage.objects';

  execute $policy$
    create policy field_admin_add_photo_insert
    on storage.objects
    for insert
    to authenticated
    with check (
      bucket_id = 'plant-photos'
      and name ~ '^[a-z0-9-]+/field_[0-9a-f-]{36}\.jpg$'
      and field_admin.is_admin()
    )
  $policy$;

  execute $policy$
    create policy field_admin_add_photo_select
    on storage.objects
    for select
    to authenticated
    using (
      bucket_id = 'plant-photos'
      and name ~ '^[a-z0-9-]+/field_[0-9a-f-]{36}\.jpg$'
      and field_admin.is_admin()
    )
  $policy$;

  execute $policy$
    create policy field_admin_add_photo_delete
    on storage.objects
    for delete
    to authenticated
    using (
      bucket_id = 'plant-photos'
      and name ~ '^[a-z0-9-]+/field_[0-9a-f-]{36}\.jpg$'
      and owner = auth.uid()
      and field_admin.is_admin()
    )
  $policy$;
end;
$field_photo_policies$;
