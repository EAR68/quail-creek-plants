# Admin field check (v1 plan)

Status: design only. This document and `supabase/migrations/20261112230000_admin_field_check_draft.sql` are the whole change. The migration is a draft. It has not been applied to qcw-staging (`hygtvkiwgcqxmzxjvpwl`) or qcw-production (`uagcaktdfuydmthawjig`). No app feature code is in this change. Do not run `supabase db push`, the Supabase SQL editor, or `apply_migration` for this file until Eric approves the open questions below and explicitly approves a staging apply.

Readers are seniors. Later screens use the existing type scale (body 18, large body 20) and the existing touch sizes (`theme.size.minTap` is 48, `theme.size.button` is 56). Controls have screen-reader labels.

## What residents get

A corrected pin shows up for everyone on the next successful catalog refresh. Public read rules stay as they are:

- `plant_locations` is visible when `status = 'approved'` and (`private_yard = false` or `catalog_settings.yard_spots_publishable`).
- `photo_spots` stays the postgres-owned view over `photos.location_id`. This work does not recreate it.
- Column grants stay column-specific. `private_note`, `owner_ok_at`, `owner_ok_by`, `created_at`, and `updated_at` stay ungranted to `anon` and `authenticated`.
- Checks and the unique key stay: `lat`/`lon` are `numeric(10,6)`, `location_lat` / `location_lon` are the world bounds, `location_status` is `pending` or `approved`, `location_owner_ok` requires `owner_ok_at` on an approved private-yard row, and `(plant_id, lat, lon)` is unique.

`yard_spots_publishable` is false on both projects (read 12 Nov 2026). Private-yard spots are off the public map today. v1 field check edits spots that are already on that map.

## What was read, and not changed

Read-only checks on 12 Nov 2026:

| Fact | Staging | Production |
| --- | --- | --- |
| RLS on `plants`, `photos`, `plant_locations`, `catalog_settings` | on | on |
| `anon` / `authenticated` table writes | none | none |
| `photo_spots` view | absent | present, owner `postgres` |
| `photos.location_id` | absent | present |
| Auth users | 0 | 1 (the plant-photos uploader) |
| `plant_locations_guard` | present | same body |

The production uploader is the subject of storage policies `qcw_plant_uploader_insert`, `qcw_plant_uploader_select`, and `qcw_plant_uploader_delete` on bucket `plant-photos`. This design does not alter those policies, does not grant that user admin, and does not sign the app in as that user.

Staging is behind production: the photo-spot migration in the repo is not on staging. Field-check SQL does not depend on `photo_spots`. Applying that older migration to staging is a separate decision (open question 8).

## Sign-in

Email one-time code, typed in the app. Supabase sends a code when the client calls `signInWithOtp`, and the session starts at `verifyOtp({ email, token, type: 'email' })`. The magic-link email template is changed, on staging first, so the message contains `{{ .Token }}` and no link. A six-digit code is one screen with large type. A link would have to open `quailcreekplants://` and is a later option, not v1.

The client passes `shouldCreateUser: false`. The About screen is the only entry: a "Staff sign in" control under the version line. Launch, the home tab, and the map do not ask anyone to sign in. A signed-in person who is not an admin sees "This sign-in cannot change the map." and no field-check controls.

Session:

- One Supabase client. Catalog reads keep the same tables, columns, and `status=eq.approved` filter. `authenticated` already has the same read grants and the same RLS as `anon`, so a staff session does not widen the catalog.
- `persistSession` and `autoRefreshToken` stay on, so a walk does not end when the access token expires (about an hour). The refresh token is what keeps the session.
- The session is stored with `expo-secure-store` (SDK 57), chunked, because some iOS versions reject a value near 2048 bytes and a session JSON can be larger. Accessibility `AFTER_FIRST_UNLOCK`. No biometric prompt in v1.
- The catalog cache key `quail-creek.staging-catalog.v1` never holds a token. Log lines never include the access token, the refresh token, or the email.

Staff accounts are created by an invite after the allow-list row exists. Public sign-up on both projects should be off before the sign-in screen ships. The uploader account already exists, so turning sign-up off does not remove it.

## Who is an admin

Schema `field_admin` is not added to the API exposed schemas (`public` stays the catalog schema). Tables live there. RLS is enabled and forced. There are no policies, so the default is deny. `anon`, `authenticated`, and `service_role` get no table privileges. The Data API and GraphQL cannot read these tables.

| Table | Purpose |
| --- | --- |
| `field_admin.admin_emails` | Allow-list. Empty in the draft. A later approved statement inserts Eric's address. |
| `field_admin.admins` | `user_id` of people who may call the RPCs. Filled by a trigger when `auth.users.email` matches the allow-list. |
| `field_admin.spot_state` | Latest "Position confirmed" time for a spot. Not a public column. |
| `field_admin.location_audit` | Append-only trail. |

The trigger is `security definer` with `search_path = ''` because the auth service inserts users and does not own `field_admin`. The draft grants `supabase_auth_admin` usage on the schema and execute on that one trigger function, so a new user can be matched to the allow-list. That grant does not include the tables. Removing an allow-list row does not remove an `admins` row. Taking admin away is deleting that `admins` row and revoking that user's sessions. v1 has no in-app "add an admin" screen. Another admin is a later insert into `admin_emails`.

Authorization reads `field_admin.admins`, not `user_metadata` and not a JWT role claim. Claims can be stale, and `user_metadata` is editable by the user. Every RPC checks the table inside the transaction.

The draft does not insert an email and does not insert the uploader.

## RPCs

The privileged functions are in `field_admin`. They are `security definer`, `search_path = ''`, and every name inside them is schema-qualified. They are owned by `postgres`. On these projects `postgres` has `BYPASSRLS` and is not a superuser, so the function can write while forced RLS still denies `authenticated`. That is what lets the RPC update `plant_locations` without an `UPDATE` grant for signed-in users. `service_role` also bypasses RLS, which is why the draft revokes its table grants too. Bypassing RLS does not grant privileges the role does not have.

PostgREST only exposes schemas listed in the API settings. `field_admin` stays off that list, so those functions are not HTTP endpoints. The app calls four `security invoker` wrappers in `public`, which is already exposed:

| Wrapper | Private function | Effect |
| --- | --- | --- |
| `admin_am_i_admin()` | `is_admin()` | Boolean for this session only. |
| `admin_move_spot(location_id, lat, lon, allow_far)` | `move_spot` | Move, audit, confirm, bump revision. |
| `admin_confirm_spot(location_id)` | `confirm_spot` | Mark confirmed. Coordinates unchanged. Revision unchanged. |
| `admin_undo_spot(location_id)` | `undo_spot` | Reverse the latest audit row for that spot. |
| `admin_spot_checks(location_ids)` | `spot_checks` | Confirmed times for pins on the map. At most 200 ids. |

`EXECUTE` on the wrappers is granted to `authenticated` and revoked from `PUBLIC` and `anon`. The private functions grant `EXECUTE` to `authenticated` only so the invoker wrapper can call them. Their bodies reject anyone who is not in `field_admin.admins` before any write. `anon` has no execute and no schema usage.

Each wrapper is one transaction: the audit insert and the catalog update commit together or not at all. Errors use stable codes and short messages (`not_admin`, `spot_not_found`, `not_on_map`, `no_change`, `same_plant_overlap`, `too_far`, `bad_coordinate`, `nothing_to_undo`, `spot_changed`, `revision_missing`). The message does not include coordinates, emails, or constraint values, because Postgres logs the exception text.

`actor_email` is copied from `auth.users` for `auth.uid()` inside the function. The client cannot send it.

Move and undo update only `lat`, `lon`, and `updated_at`. They leave `status`, `private_yard`, notes, and `owner_ok_*` as they are. Coordinates are rounded to 6 decimal places before the write, which is what `numeric(10,6)` stores (about 0.1 m). A move that rounds to the current point returns `no_change` and writes nothing.

The spot must already be on the public map: `status = 'approved'` and the same private-yard gate as `locations_public_exact`. A hidden yard spot or a pending spot returns `not_on_map`.

A move that lands on another spot of the same plant hits `plant_locations_plant_id_lat_lon_key` and returns `same_plant_overlap`. Bounds outside -90/90 or -180/180 return `bad_coordinate`.

## The approval guard

`plant_locations_guard` is a `BEFORE UPDATE` trigger on both projects. Any coordinate change clears `owner_ok_at` and `owner_ok_by`, and sets `status` from `approved` to `pending`. That would take a corrected pin off the public map, which breaks "corrected spots appear for everyone." It would also fail `location_owner_ok` if a later change tried to keep an approved private yard without consent.

The draft teaches the trigger one exception. When the transaction-local setting `field_admin.preserve_approval` is `on`, a coordinate change keeps `status` and `owner_ok_*`. Only `move_spot` and `undo_spot` set that value, and only after the admin check. The setting is local to the transaction (`set_config(..., true)`). PostgREST does not carry it across requests. The catalog importer does not set it, so an import that moves a pin still returns the spot to `pending`.

A publishable private-yard pin, if the yard flag is turned on later, stays approved and keeps owner consent. That is a deliberate exception for a field check. A direct update still clears consent.

## Far moves

Two thresholds, both easy to change before apply:

- The phone asks "This pin moved about N meters. Save it anyway?" when the move is over **50 m**. `src/data/distance.ts` already computes meters.
- The server rejects a move over **500 m** with `too_far` unless `allow_far` is true. The client sends `allow_far` only after the person confirms that dialog.

Undo does not use the 500 m cap. Restoring the previous point is the point of undo. Undo refuses when the current coordinates or confirmed flag no longer match the latest audit row (`spot_changed`), so it does not overwrite an importer edit.

## Audit and undo

`field_admin.location_audit` is append-only. A row stores the spot id, plant id, action (`move`, `confirm`, or `undo`), old and new `numeric(10,6)` coordinates, whether the spot was confirmed before and after, `actor_id`, the server-copied email, and `created_at`.

There is no `UPDATE` and no `DELETE` grant. Undo inserts a new row whose old/new values swap the previous row. Undoing an undo puts the pin back. v1 has one Undo button for the latest action on that spot, not a history browser. The rows stay for a later private review.

A move sets "Position confirmed" on the new point. A confirm-only action stores the same coordinates in old and new, and does not bump the public revision. Undo of a confirm restores the previous confirmed flag.

Nothing in this table is granted to `anon` or `authenticated`, selected by the catalog client, written into the app bundle, or passed to `console.warn`.

## Catalog refresh

Today, in `src/services/remoteCatalog.ts`:

- `catalogFreshness` counts plants and photos, and may read a `generated_at` stamp. It does not look at latitude or longitude. Remote rows do not copy `generated_at` (`PLANT_COLUMNS` omits it), so a stored catalog is judged by those two counts.
- `cacheIsAtLeastAsNew` uses that comparison when a fetch fails, to choose the on-phone cache or the bundled catalog. The same plant count and photo count counts as "at least as new," including when only a pin has moved.
- A successful `loadRemoteCatalog` still downloads `plants`, `photos`, `plant_locations`, and `photo_spots`, then writes the cache. An online refresh therefore does pick up a move today. Pull-to-refresh, cold start, and the foreground retry all use that path.

The count comparison cannot see a move. Two holes follow:

1. After a failed fetch, an older cache with the same counts wins over a newer bundled catalog whose only change is a moved pin.
2. Any later shortcut that skipped the download when the counts matched would leave the old pin on the phone. The fix below is that shortcut, and it must not use counts.

Fix, in the same release as the move button:

1. Add `catalog_settings.catalog_revision bigint not null default 1`. Grant `SELECT` on that column to `anon` and `authenticated`, the same way `yard_spots_publishable` is granted. The table already has the single-row check `id = 1`.
2. `move_spot` and `undo_spot` increment it in the same transaction as the coordinate change. `confirm_spot` does not.
3. Store `{ format, revision, records }` in the existing cache. Bump `CATALOG_CACHE_FORMAT` so older envelopes still load and are treated as "revision unknown."
4. On refresh, read `catalog_revision` first. When it equals the stored revision, keep the cached records. When it differs, or the read fails (production before this column exists), download the four tables and replace the cache. A moved pin changes the revision while the counts stay the same, so the new coordinates replace the cache.
5. Extend `catalogFreshness` with a signature of spot id, latitude, and longitude. Cache-versus-bundle then sees a coordinate-only bundle as newer. That covers a phone that is offline when a new binary ships moved pins.

Catalog requests stay on the publishable key headers they use now. The revision request is one more select on `catalog_settings`. It is a public integer. It is not an audit id and not a user id.

After a successful save, this phone calls the existing `catalog.refresh()` so its memory and cache match the server. Other phones pick up the pin the next time they refresh.

## Map

Pins are WebGL layers inside the map WebView (`src/components/mapHtml.ts`, hosted by `PlantMap` on `src/app/(tabs)/map.tsx`). The map file already records that DOM markers stick on this Android WebView and that writing `left`/`top` cancels drags. Move mode does not use a MapLibre DOM marker.

Field check is a staff sheet on the spot that is already open. Residents do not see it. `admin_am_i_admin` must be true.

- **Position confirmed.** A large button, "Mark position confirmed", calls `admin_confirm_spot`. After that, the sheet reads "Position confirmed" with the time. The badge comes from `admin_spot_checks`, not from a public column.
- **Move.** Long-press the selected pin for about half a second. The WebView posts `{ type: "pin-hold", id, spot }` to React Native. Pan is turned off. Further pointer moves update that one GeoJSON feature on the canvas. Save and Cancel are native buttons under the map, 56pt tall, labeled "Save new position" and "Cancel move".
- **Use my current location.** A fresh `expo-location` fix at high accuracy, separate from the home list's balanced fix. The sheet shows the accuracy in meters when `coords.accuracy` is present ("Accurate to about 12 meters") and the age of the fix. `readDeviceFix` in `src/services/deviceLocation.ts` does not return accuracy. When that path is the only fix, the sheet says "Accuracy unknown" and does not invent a number.
- **Nudge.** Four arrow buttons and a step of 1 m, 5 m, or 20 m. Each control is at least 48pt, and the arrows are 56pt. Labels are spoken in full: "Move the pin 5 meters north." One meter is safely above the 0.1 m stored by `numeric(10,6)`. The step math is a pure function next to `distanceMeters`, with a unit test.
- Colocated pins: the held feature is one `plant_locations.id`. Neighbors stay where they are.
- Cancel copies the catalog coordinates back onto the feature. No RPC.
- Save runs the 50 m confirm, calls `admin_move_spot`, then `catalog.refresh()`. A rejected save leaves the draft pin on screen and shows a large message ("That spot already has a plant here", "This move needs internet", "This move is too far").

## Offline

Staff can look at the cached map offline. The last `admin_am_i_admin` result can stay in memory so the sheet is still there. Writes do not queue. A queued move could land on a spot the server has since changed. The sheet says "This change needs internet" and keeps the unsaved position until Save works or the person taps Cancel.

## Tests (written first in the implementation phase)

No test file goes under `src/app`. `src/__tests__/appDir.test.ts` already fails the build if one does. Database tests are a SQL script run inside a transaction that rolls back. They are not run against production. They set the request role and JWT subject the way Supabase RLS tests do, with three fixtures: `anon`, `authenticated` non-admin, and an allow-listed admin.

| Case | Expected |
| --- | --- |
| `anon` calls every wrapper | permission denied, no row change |
| `anon` or `authenticated` selects `field_admin` tables, including the audit | permission denied. The tables are absent from `/rest/v1/` |
| `authenticated` non-admin calls move, confirm, undo | `not_admin`, no audit row, revision unchanged |
| Admin confirm | audit row, coordinates unchanged, revision unchanged, public columns unchanged |
| Admin move | coordinates updated, `status` still `approved`, `owner_ok_*` unchanged, one audit row, revision + 1 |
| Move of a private-yard spot while `yard_spots_publishable` is false | `not_on_map` |
| Move onto the same plant's other spot | `same_plant_overlap`, no audit row |
| Latitude 91, or a value that cannot round into `numeric(10,6)` | `bad_coordinate` |
| Move farther than 500 m without `allow_far` | `too_far` |
| Same move with `allow_far` | saved |
| Direct `UPDATE` of `lat` without the setting (importer path) | guard sets `pending` and clears `owner_ok_*` |
| Undo | previous coordinates restored, new audit row, revision + 1 |
| Undo when the row was edited outside the audit | `spot_changed` |
| Undo when nothing was recorded | `nothing_to_undo` |
| Catalog cache with the same plant and photo counts, a new revision, and a new latitude | cache replaced |
| Cache whose revision matches the server | four-table download skipped, coordinates kept |
| Failed revision read | full download, same as today |
| Cache versus bundle with the same counts and a different spot signature | bundle wins when the fetch fails |
| App source and the release bundle | no admin email, no audit row, no service-role key |

A source test can assert the migration file still says `DRAFT` and that this plan links to it, so a later apply is a conscious edit.

## Rollout

1. Eric answers the open questions. The draft SQL is edited if a threshold, the confirm-on-move choice, or the email changes.
2. Apply the migration to qcw-staging only, with explicit approval. Then insert Eric's email into `field_admin.admin_emails` and invite that user on staging. Confirm the trigger created `field_admin.admins` and did not add anyone else.
3. Point a staging app build at staging. Walk one pin: confirm, nudge, drag, save, undo, and a second phone's pull-to-refresh. Confirm the public REST response still omits `private_note` and the audit schema.
4. Production apply is a separate approval from Eric. It is the same SQL. It does not touch storage policies. The production uploader is not added to `admins`.
5. The app release that contains the sign-in screen and the revision check ships after production has the column. Older apps ignore the column and keep doing a full download, so they still see moved pins once a refresh succeeds.

## Effort

This is one feature with a hard server boundary and a careful map gesture. It is not a new catalog.

- The database shape is the draft SQL in this change: private schema, five wrappers, the guard exception, and one public integer. Applying and inviting Eric is a short follow-up after approval.
- Auth is a new module outside `src/app`, a staff screen route, and a few lines on About. Dependencies, when implementation starts: `@supabase/supabase-js` and `expo-secure-store`, installed with `npx expo install`.
- The map is the largest client change. Move mode is a new WebView message and a native sheet on the map screen. Nudge math and the 50 m prompt are pure functions with unit tests.
- The cache fix is local to `remoteCatalog.ts` and its existing test file.
- Role tests are a rolled-back SQL script plus the catalog tests above.

The risky pieces are the guard exception (a move must stay published) and the WebView gesture (DOM marker drag is already known to fail on this Android WebView). The revision integer is the small piece that makes a coordinate-only edit visible.

## Open questions for Eric

1. Which email should receive the sign-in code? The About screen lists `quailcreekwonder@gmail.com`. Confirm that address, or send a different one. It will be stored only in `field_admin.admin_emails` on the server, in a follow-up statement, not in this draft and not in the app.
2. Is a six-digit email code the sign-in you want? The plan uses that and leaves magic links out of the message so the phone does not have to open a browser.
3. Should the phone stay signed in until you tap Sign out? The plan does that, with the refresh token in the encrypted store, and without Face ID or fingerprint.
4. Are 50 m (the "are you sure?" dialog) and 500 m (the server stop, unless you confirmed) the right distances?
5. Are nudge steps of 1 m, 5 m, and 20 m right?
6. Should saving a move also mark the spot "Position confirmed"? The plan does that. A separate confirm button remains for "the pin is already right."
7. Is one Undo button for the latest change on that spot enough? The full trail is still stored. Undo of an undo puts the pin back.
8. Staging has no `photo_spots` view and no `photos.location_id`. Production does. Should the existing photo-spot migration be applied to staging before field-check testing? This draft does not do that.
9. When `yard_spots_publishable` is turned on later, a field-check move of a yard pin keeps it approved and keeps owner consent. Direct edits and the importer still clear consent and set the spot back to pending. Is that the rule you want?
10. Adding another admin later: is a private insert of their email enough for v1, with no screen for it?
