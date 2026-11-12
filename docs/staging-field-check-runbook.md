# Apply field check on staging

Project: qcw-staging (`hygtvkiwgcqxmzxjvpwl`).

Do not run these steps on qcw-production (`uagcaktdfuydmthawjig`).

The app does not apply migrations. Run them in the staging SQL editor, in this order, as the database owner:

1. `supabase/migrations/20261102180000_photo_spots.sql`
   Staging does not have `photos.location_id` or the `photo_spots` view yet. Production already does. Skip this file on production if it was already applied.
2. `supabase/migrations/20261112230000_admin_field_check_draft.sql`
3. `scripts/staging/seed-admin.sql`
   This inserts `ericrosenberg@gmail.com` with the display name `Eric` into the private allow-list. It is not part of the migration history, so a later production migrate will not copy it.

Then, still on staging only:

4. Authentication → Users → invite `ericrosenberg@gmail.com` if that user does not exist. The database trigger copies the user into `field_admin.admins`. Confirm with:

```sql
select u.email, a.display_name
from field_admin.admins as a
join auth.users as u on u.id = a.user_id;
```

The result should be one row, Eric, and not the plant-photos uploader.

5. Authentication settings for the six-digit code:

- Email provider stays on.
- Turn off “Allow new users to sign up”. The app also sends `shouldCreateUser: false`.
- Email template (Magic Link / OTP): body contains `{{ .Token }}` and no link. Example: “Your Quail Creek Wonder code is {{ .Token }}”.
- Email OTP length stays 6.
- Email OTP expiration: 600 seconds is a good fit for a typed code. That same setting also times out other email links.
- No redirect URL is required for the code. Leave `quailcreekplants://` unused until a later magic-link version.
- Do not add the schema `field_admin` to Exposed schemas.

6. Install a staging build that points at `https://hygtvkiwgcqxmzxjvpwl.supabase.co`. Public visitors still see no Field check button and no sign-in prompt except the Team sign-in row at the bottom of About.

A yard pin that is on the map stays approved when it is moved, and `owner_ok_at` / `owner_ok_by` stay as they were. While `yard_spots_publishable` is false, those pins are not on the map, so field check does not edit them.

Another admin, later, is `docs/add-admin.sql`. There is no screen for it.
