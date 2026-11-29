# Production migration plan

Plan only. Do not run these steps on qcw-production (`uagcaktdfuydmthawjig`) until Eric approves that run. Do not apply migration 5 to staging from this document either; staging already has migration 4, and migration 5 waits for its own approval.

This describes how production would receive migrations 1 through 5. It does not change the `Do not apply to qcw-production` headers. Those headers stay until Eric approves the production run, and only then are they updated.

## What production is missing

Production does not have the `field_admin` schema, does not have `catalog_settings.catalog_revision`, and has no migration-history rows for these five files. Its public tables match staging: `photos.id` is a uuid, and `plants.id` and `plant_locations.id` are text. `photo_spots` may already exist there. Migration 1 uses `add column if not exists`, `create index if not exists`, and `create or replace view`, so running it on that database replaces the view with the same-plant join instead of failing on the existing column.

## One transaction, or a strict sequence

Run the five files in this order. Prefer a single transaction so a failure rolls everything back. If the session cannot hold one transaction across all five, run them strictly in this order and stop at the first error. Do not skip ahead.

1. `supabase/migrations/20261102180000_photo_spots.sql`
2. `supabase/migrations/20261112230000_admin_field_check_draft.sql`
3. `supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql`
4. `supabase/migrations/20261129140000_community_groundwork.sql`
5. `supabase/migrations/20261129180000_community_followups.sql`

Migration 4 is already applied on qcw-staging and must not be edited. Migration 5 is the follow-up: forced row security on the backup table, indexes for the `community_id` foreign keys, and the comment that records why `photo_spots` stays a definer view.

## Admin seed

The seed is not part of the migration files, so a migrate of 1 through 5 does not create an admin.

After migration 2, and before inviting anyone from the app, run a production allow-list insert in the SQL editor as the database owner. Use `docs/add-admin.sql` with the real address and display name. Do not run `scripts/staging/seed-admin.sql` on production. That file is staging only.

Then, if that person does not already have an auth user, invite the same address from Authentication → Users. The trigger copies a matching user into `field_admin.admins`. Leave sign-ups off. Do not add `field_admin` to Exposed schemas.

## Before and after capture

Capture the public catalog before the transaction, and again after it commits. Use the read-only script. It selects only columns anon can read. It does not filter or order `catalog_settings` by `id`.

```sh
SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/staging/community-groundwork-verify.mjs before
# run migrations 1 through 5, then:
SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/staging/community-groundwork-verify.mjs after
node scripts/staging/community-groundwork-verify.mjs diff
```

Point the URL and key at production only for that approved run. `diff` must print `Catalog reads match.` A changed read means stop and undo. Do not run the script as part of writing this plan.

## Undo order

Undo the newest file first. Both scripts are safe to run again.

1. `supabase/rollback/20261129180000_community_followups_down.sql`
2. `supabase/rollback/20261129140000_community_groundwork_down.sql`

There is no undo script here for migrations 1 through 3. Reversing those is a separate decision.

Each community undo deletes its own version from `supabase_migrations.schema_migrations` when that table exists (`20261129180000`, then `20261129140000`). That is what lets the file be applied again. Local tests have no such table, so the delete is skipped. Leave the history row in place only if Eric wants the history to keep saying that version ran. In that case, delete the optional `schema_migrations` block from the script before running it.

## Headers

The `Do not apply to qcw-production` lines in the migration files stay as they are for this plan. Update them only after Eric approves the production run, in the same change that records that the run happened. Do not update them earlier.
