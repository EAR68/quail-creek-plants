# Production migration plan

Migrations 1 through 5 are applied on qcw-production (`uagcaktdfuydmthawjig`). Eric approved that run directly. The record is in Applied, below. Do not apply these files again.

Staging already has migrations 1 through 5. QA passed migration 4 and migration 5 there. Those two files stay as applied and are not edited. The old `Do not apply to qcw-production` header comments now say the file was applied, with the production version.

## Applied

Applied to qcw-production on November 29, 2026, from 1:10 PM to 1:12 PM ET, with Eric's direct approval. `apply_migration` wrote one history row per file. `version` is the apply timestamp. `name` is the file stem.

| File | Recorded version |
| --- | --- |
| `20261102180000_photo_spots` | `20261129181023` |
| `20261112230000_admin_field_check_draft` | `20261129181101` |
| `20261113000100_field_check_identity_and_photo_spots` | `20261129181114` |
| `20261129140000_community_groundwork` | `20261129181128` |
| `20261129180000_community_followups` | `20261129181151` |

## Pending

QA passed migration 6 at `23e7e4b`. It is not applied on production or staging. Production and staging use the same order. Do not invite an unconfirmed user before this file is applied.

`supabase/migrations/20261129190000_admin_grant_requires_confirmed_email.sql` changes the allow-list grant. Today an insert into `auth.users` grants admin when the email is on the allow-list, even if `email_confirmed_at` is null. After this file, a grant happens on insert only when `email_confirmed_at` is already set, and on update only when `email_confirmed_at` goes from null to a time. An already confirmed email change still matches the allow-list. A second grant does not add a second row. The undo is `supabase/rollback/20261129190000_admin_grant_requires_confirmed_email_down.sql`.

Migration 6 does not backfill a grant that was missed, and it does not revoke a grant made before it. Removing an address from the allow-list does not revoke an existing `field_admin.admins` row. That matches migrations 1 through 5.

On production, and again on staging:

1. Apply migration 6.
2. Create Eric's user with the Auth admin API, already confirmed, and send no email. His address must already be on the allow-list (`docs/add-admin.sql` on production; the staging seed on staging). Do not copy a staging auth id onto production.
3. Verify `field_admin.admins` and `field_admin.admin_communities` both have that project's `user_id` for `quail-creek`.
4. Set `disable_signup=true`.

## What production was missing

Before that run, production had no `field_admin` schema, no `catalog_settings.catalog_revision`, and no migration-history rows for these five files. Its public tables match staging: `photos.id` is uuid, and `plants.id` and `plant_locations.id` are text. It has 44 plants, 210 photos, and 65 spots. It already has `photos.location_id`, the `photo_spots` view, and an empty `catalog_releases` table. The live remote catalog depends on the photo-spot objects. Migration 1 uses `add column if not exists`, `create index if not exists`, and `create or replace view`, so running it replaces the view with the same-plant join instead of failing on the existing column.

## How the history rows get written

Each file is applied with Supabase `apply_migration`, one file at a time. That call commits before the next file starts. It inserts one row into `supabase_migrations.schema_migrations` per file. The `version` column is the apply timestamp (staging recorded `20261129155026` for migration 4 and `20261129163625` for migration 5; production's versions are in Applied). The `name` column is the file stem (`20261129140000_community_groundwork`, `20261129180000_community_followups`, and the same pattern for files 1 through 3). The undo scripts delete a row by that name when the column exists, and also by the filename version or the known staging timestamp. They do nothing when the history table or those columns are absent.

There is no single transaction around all five files. Apply them in this order and stop at the first error:

1. `supabase/migrations/20261102180000_photo_spots.sql`
2. `supabase/migrations/20261112230000_admin_field_check_draft.sql`
3. `supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql`
4. `supabase/migrations/20261129140000_community_groundwork.sql`
5. `supabase/migrations/20261129180000_community_followups.sql`

If file N fails, the files before it are already committed. Stop. Do not continue to a later file.

If migration 1 succeeded and a later file fails, keep migration 1 in place. The live remote catalog already depends on `photo_spots` and `photos.location_id`. Undo only the files after migration 1, newest first. Undo migration 1 only as part of a full restore from the backup below, never as the response to a later file failing.

| Failure during | Undo, in this order |
| --- | --- |
| 1 | Do not run the migration-1 undo on the live catalog. Restore the database from the backup if this file itself has to be reversed. |
| 2 | undo 2. Leave migration 1. |
| 3 | undo 3, then undo 2. Leave migration 1. |
| 4 | undo 4, then 3, then 2. Leave migration 1. |
| 5 | undo 5, then 4, then 3, then 2. Leave migration 1. |

Undo files:

1. `supabase/rollback/20261129180000_community_followups_down.sql`
2. `supabase/rollback/20261129140000_community_groundwork_down.sql`
3. `supabase/rollback/20261113000100_field_check_identity_and_photo_spots_down.sql`
4. `supabase/rollback/20261112230000_admin_field_check_draft_down.sql`
5. `supabase/rollback/20261102180000_photo_spots_down.sql`

Each undo is safe to run again. Undo 1 drops `photo_spots` and `photos.location_id`. That removes objects the live catalog already uses, so it belongs only in a full restore from backup. Do not run it after a later file fails.

## Before and after capture

Current production has no `catalog_revision`, so the before-capture must not ask for it. `pre-m2` reads only plants, photos, approved `plant_locations`, and `photo_spots`. After migration 2, `catalog_settings.catalog_revision` is a known addition. `diff` still requires the four catalog reads to match, and it does not treat the new revision read as a failure.

```sh
SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/staging/community-groundwork-verify.mjs pre-m2
# apply files 1 through 5, stopping at the first error
SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/staging/community-groundwork-verify.mjs after
node scripts/staging/community-groundwork-verify.mjs diff
```

Point the URL and key at production only for the approved run. `diff` must print `Catalog reads match.` A changed plant, photo, location, or photo-spot read means stop and undo. Do not run the script against production while writing this plan.

## Dry run

Rehearse the whole path on a local PGlite database seeded from the repo's production-like fixture. That fixture uses `photos.id uuid`, text ids for plants and locations, and no `catalog_revision`. It does not open a Supabase branch.

```sh
node scripts/staging/prod-migration-rehearsal.mjs
```

The script applies 1 through 5, checks that `catalog_revision` appeared, undoes 5 through 1, and checks the public rows and id types are back. That full undo includes undo 1, which is the backup-restore check, not the partial-failure rule above. `src/services/prodMigrationRehearsal.test.ts` runs that script. The fresh-database test in `src/services/adminFieldCheck.db.test.ts` applies 1 through 5 and undoes 5 through 1 on a base that starts without these objects, including history rows stored under apply timestamps.

The rehearsal fixture includes production's empty `catalog_releases` table, its existing `photo_spots` view, and `photos.location_id`. An earlier fixture omitted all three, so migration 1's replace-view path and the `catalog_releases` branches in migrations 4 and 5 were not exercised. This fixture runs those paths: migration 1 replaces the view and leaves `location_id` in place, and migrations 4 and 5 add `community_id` and its index on the empty releases table. The ending undo 1 still drops the view and the column, which is why a partial failure must not run that script.

## Backup

Eric's Supabase plan has daily backups only. It does not have point-in-time recovery. Do not add a paid backup add-on for this run. Before applying, Eric chooses either or both of these free checks:

- Open the Supabase dashboard and confirm the latest daily backup timestamp is from the last night, so a restore has a recent base.
- Take a schema-plus-data `pg_dump` with Eric's own database token, and keep that file off the repo. The agent does not run `pg_dump` and does not hold the token.

Neither step is a substitute for the other. Both are Eric's choice.

## Locks and downtime

`CREATE INDEX` in migration 5 is not `CONCURRENTLY`, so each index takes a brief lock on its table. At production's size, 44 plants, 210 photos, and 65 spots, that lock lasts milliseconds, not a maintenance window. Still apply during a quiet hour so a walker is not mid-save if a statement waits on that lock. The other files change functions, one view, and empty-or-small admin tables. They do not rewrite the photo files.

## Admin seed

Do not copy staging auth user ids onto production. The seed is not inside the migration files. Do not run `scripts/staging/seed-admin.sql` on production. The order for creating Eric's confirmed user is in Pending, above. Do not invite an unconfirmed user before migration 6.

Do not add `field_admin` to Exposed schemas.

## Headers

The header comments now say `Applied to qcw-production 2026-11-29 (version X)`, using the version from the Applied table. The SQL under those comments is unchanged.
