-- Add a field-check admin. Run in the SQL editor as the database owner.
-- There is no admin-management screen in v1.
-- Replace the address and the display name. Do not commit real addresses
-- from this snippet; the staging seed lives in scripts/staging/seed-admin.sql.

insert into field_admin.admin_emails (email, display_name)
values ('person@example.com', 'Display Name')
on conflict (email) do update
  set display_name = excluded.display_name;

-- If that person already has an auth user, the trigger adds field_admin.admins.
-- If not, invite the same address from Authentication → Users. The user
-- trigger does the same copy. Sign-up from the app stays off
-- (shouldCreateUser false).

-- To remove admin access later, delete the row and revoke their sessions.
-- Deleting the allow-list row alone does not remove an existing admin.
-- delete from field_admin.admins where user_id = '<auth user uuid>';
