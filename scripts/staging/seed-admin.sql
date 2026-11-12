-- Staging only. Do not run this on qcw-production.
--
-- Seeds the first field-check admin after the field-check migration.
-- The address is not compiled into the app. Run it in the staging SQL editor
-- as the database owner, then invite this address in Authentication if the
-- user does not exist yet. The trigger copies a matching auth user into
-- field_admin.admins.

insert into field_admin.admin_emails (email, display_name)
values ('ericrosenberg@gmail.com', 'Eric')
on conflict (email) do update
  set display_name = excluded.display_name;
