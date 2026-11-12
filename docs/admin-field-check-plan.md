# Admin field check (v1 plan)

Status: design only. This document and `supabase/migrations/20261112230000_admin_field_check_draft.sql` are the whole change. The migration is a draft. It has not been applied to qcw-staging (`hygtvkiwgcqxmzxjvpwl`) or qcw-production (`uagcaktdfuydmthawjig`). No app feature code is in this change. Do not run `supabase db push`, the Supabase SQL editor, or `apply_migration` for this file until Eric approves the open questions below and explicitly approves a staging apply.

The screen design is Kai Moreno's UX spec of 12 Nov 2026 (12 screens, plus the overview board). Where that spec and the earlier field-check notes differ, the UX spec wins. Sign-in on that board is a placeholder. This plan fills it with a six-digit email code.

Readers are seniors. Body text follows the phone's text size. The field-check bar caps at 1.5x and the arrow words cap at 1.6x, so "Done" and the arrow pad still fit on a 390dp-wide phone. Touch targets are at least 48dp. The arrow pad is 64dp. Save, Cancel, and the sheet buttons are at least 56dp. Meaning uses a word or a shape as well as a color. The palette matches the app: sand `#F7EFE2`, ink `#1F1A17`, green `#2F5D3A`, sky `#1E5A85`, terracotta `#A3402A`.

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

Staging is behind production: the photo-spot migration in the repo is not on staging. Field-check SQL does not depend on `photo_spots`. Applying that older migration to staging is a separate decision (open question 3).

## Sign-in

The method is a six-digit email code. Supabase sends it from `signInWithOtp`, and the session starts at `verifyOtp({ email, token, type: 'email' })`. On staging first, the email template contains `{{ .Token }}` and no link, so the phone does not have to open a browser. The client passes `shouldCreateUser: false`. The sign-in screen keeps the UX layout: title "Team sign-in", the line "For volunteers who check plant spots. You don't need this to use the app.", an email field (56dp), "Send code", a green "Code sent. Check your email.", a 6-digit field (56dp, `textContentType=oneTimeCode`), "Sign in" (60dp), and "Send a new code". Errors sit under the field in a terracotta-bordered box with an icon and words.

About is the only entry. The last row, under a divider, is a plain 48dp "Team sign-in ›" in muted ink. There is no secret tap and no badge. After sign-in that row reads "Signed in as team member · Sign out". Sign out is its own 48dp target and asks "Sign out of team tools?" with Cancel and Sign out. Launch, the home tab, and the map do not ask anyone to sign in.

The map header shows a sky "Field check" button (56dp, clipboard icon plus the words) only when this session is an admin. A signed-in person who is not an admin does not get that button.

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
| `field_admin.admin_emails` | Allow-list, plus a `display_name` for the sheet ("Eric"). Empty in the draft. A later approved statement inserts Eric's address and name. |
| `field_admin.admins` | `user_id` of people who may call the RPCs, and the display name copied from the allow-list. Filled by a trigger when `auth.users.email` matches the allow-list. |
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
| `admin_move_spot(location_id, lat, lon, base_lat, base_lon, request_id, source, allow_far)` | `move_spot` | Move, audit, confirm, bump revision. |
| `admin_confirm_spot(location_id, base_lat, base_lon, request_id)` | `confirm_spot` | Mark confirmed. Coordinates unchanged. Revision unchanged. |
| `admin_undo_spot(location_id, request_id, undo_of)` | `undo_spot` | Reverse one move of this admin, named by its `request_id`. |
| `admin_spot_checks(location_ids)` | `spot_checks` | For each pin: confirmed time, last-checked time, and display name. At most 200 ids. No email. |

`EXECUTE` on the wrappers is granted to `authenticated` and revoked from `PUBLIC` and `anon`. The private functions grant `EXECUTE` to `authenticated` only so the invoker wrapper can call them. Their bodies reject anyone who is not in `field_admin.admins` before any write. `anon` has no execute and no schema usage.

Each wrapper is one transaction: the audit insert and the catalog update commit together or not at all. Errors use stable codes and short messages (`not_admin`, `spot_not_found`, `not_on_map`, `no_change`, `same_plant_overlap`, `too_far`, `bad_coordinate`, `bad_source`, `nothing_to_undo`, `spot_changed`, `request_mismatch`, `revision_missing`). The message does not include coordinates, emails, or constraint values, because Postgres logs the exception text.

`actor_email` is copied from `auth.users` for `auth.uid()` inside the function. The client cannot send it. The sheet's "by Eric" line uses `display_name` from the allow-list, copied onto the audit row at write time. A blank name is shown as "Team member". The RPC never returns the email.

Move and undo update only `lat`, `lon`, and `updated_at`. They leave `status`, `private_yard`, notes, and `owner_ok_*` as they are. Coordinates are rounded to 6 decimal places before the write, which is what `numeric(10,6)` stores (about 0.1 m). A move that rounds to the current point returns `no_change` and writes nothing.

The spot must already be on the public map: `status = 'approved'` and the same private-yard gate as `locations_public_exact`. A hidden yard spot or a pending spot returns `not_on_map`.

A move that lands on another spot of the same plant hits `plant_locations_plant_id_lat_lon_key` and returns `same_plant_overlap`. Bounds outside -90/90 or -180/180 return `bad_coordinate`.

## The approval guard

`plant_locations_guard` is a `BEFORE UPDATE` trigger on both projects. Any coordinate change clears `owner_ok_at` and `owner_ok_by`, and sets `status` from `approved` to `pending`. That would take a corrected pin off the public map, which breaks "corrected spots appear for everyone." It would also fail `location_owner_ok` if a later change tried to keep an approved private yard without consent.

The draft teaches the trigger one exception. When the transaction-local setting `field_admin.preserve_approval` is `on`, a coordinate change keeps `status` and `owner_ok_*`. Only `move_spot` and `undo_spot` set that value, and only after the admin check. The setting is local to the transaction (`set_config(..., true)`). PostgREST does not carry it across requests. The catalog importer does not set it, so an import that moves a pin still returns the spot to `pending`.

A publishable private-yard pin, if the yard flag is turned on later, stays approved and keeps owner consent. That is a deliberate exception for a field check. A direct update still clears consent.

## Far moves

The threshold is **50 m**, from the UX spec. Save on a longer move opens a modal titled "Big move": "This moves Spot 2 about 120 m. That's farther than usual. Save anyway?" "Go back" is the filled sky button and the safe choice. "Save move" is white with a terracotta border. The dialog ignores an outside tap. Android Back means Go back.

The server computes the distance itself. Over 50 m it returns `too_far` unless `allow_far` is true. The client sends `allow_far` only after "Save move". There is no second, larger cutoff: a confirmed 120 m move is a real save. World bounds and `numeric(10,6)` still apply. Undo does not use the 50 m check. Putting the pin back is the point of undo.

## Idempotent saves and conflicts

The phone queues edits and retries them. Each edit carries a client `request_id` (a UUID). `location_audit.client_request_id` is unique. A retry of the same id, by the same admin, with the same spot, action, destination, and source returns the first result and does not move the pin again or bump `catalog_revision` again. The same id with a different destination returns `request_mismatch`. If two sends of the same id overlap, the second call can also return `request_mismatch` before it can see the first row. The queue tries that id once more. The follow-up returns the saved result when the payload matches, and the error stays only when it still does not. A 15-second timeout uses this: Try again keeps the id when the pin was not adjusted, so a late success and a retry cannot both apply. If the admin moves the pin again after the error, the new attempt gets a new id and the original base coordinates.

Every move and confirm also sends `base_lat` and `base_lon`, the coordinates the edit started from, rounded like the column. If the stored point is different, the RPC returns `spot_changed` and writes nothing. That is the conflict when another admin, or the importer, moved the spot while this phone was offline or in flight. The edit stays on screen. The error box uses the same terracotta frame as "Couldn't save. Check your connection." The words are "Someone else moved this spot. Your edit was not saved." The action is "Reload this spot", which drops the local edit and loads the server point. Try again would only fail again, so it is not the conflict button. The mockups draw the connection error. This sentence is the conflict case those screens do not draw.

Undo names the move it reverses (`undo_of` is that move's `request_id`). It applies only when that row is this admin's move and the spot is still at that move's destination. Otherwise it returns `nothing_to_undo` or `spot_changed`.

## Audit and undo

`field_admin.location_audit` is append-only. A row stores the spot id, plant id, action (`move`, `confirm`, or `undo`), old and new `numeric(10,6)` coordinates, distance in meters, source (`drag`, `arrows`, or `gps` on a move; null on confirm and undo), whether the spot was confirmed before and after, `actor_id`, the server-copied email, the display name, `client_request_id`, and `created_at`. `drag` means the admin panned the map under the center pin. If they use more than one method, the stored source is the last one that changed the coordinate.

There is no `UPDATE` and no `DELETE` grant. Undo inserts a new row. The full trail stays for a later private review. The screen does not browse it.

A saved move sets "Position confirmed" on the new point, which is why the pin then shows the check badge. A confirm-only action stores the same coordinates in old and new, updates the date, and does not bump the public revision. The button may be tapped again later. It only updates the date.

On the phone, undo has two layers. For about 10 seconds a toast reads "Spot 2 moved." with "Undo for 10 sec", a 56dp Undo button, and a draining line. The toast does not auto-dismiss while a screen reader is on. It closes on Undo, Done, or opening another pin. After that, "Undo last move" stays in that spot's sheet until the admin leaves field check. It is offered only for a move this admin made in this visit. One undo is sent. After it succeeds the control stays visible and does not send a second undo. Announcements: "Spot 2 moved 3 meters. Undo available." and, after undo, "Move undone. Spot 2 is back where it was." A queued edit that has not reached the server is undone by removing or reversing the queued item. An undo that does reach the server is itself a queued save.

Nothing in the audit table is granted to `anon` or `authenticated`, selected by the catalog client, written into the app bundle, or passed to `console.warn`. The on-device queue holds coordinates until sync. It lives under its own storage key, never the catalog key, and it is not logged.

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

After a successful save, this phone calls the existing `catalog.refresh()` so its memory and cache match the server. Other phones pick up the pin the next time they refresh. A queued edit is visible on this phone immediately. It bumps `catalog_revision` only when the server accepts it.

## Field check on the map

Pins are WebGL layers inside the map WebView (`src/components/mapHtml.ts`, hosted by `PlantMap` on `src/app/(tabs)/map.tsx`). The map file already records that DOM markers stick on this Android WebView and that writing `left`/`top` cancels drags. Field check does not use a DOM marker, and it does not use a long-press.

Residents never see this mode. The "Field check" button is the way in, and only for an admin.

**Chrome.** A full-width sky bar sits under the status bar: a white clipboard icon, bold "FIELD CHECK MODE", and a white 56dp "Done" with sky text. The status bar is sky. A 4dp sky border rings the map, so the mode is a shape as well as a color. Bar text grows only to 1.5x and wraps on whole words to two lines, so Done stays on screen. The bottom tab bar is hidden. Done, or Android Back, is the way out. In move mode the bar has no Done. Cancel and Save are the exits there.

**Leaving.** Done or Back during an unsaved move asks "Leave without saving the move?" with "Keep editing" and "Discard". Cancel inside move mode puts the pin back with no question, because nothing was stored. Leaving while items are queued does not discard them. It says "2 changes are waiting to save. They'll save automatically when you're online."

**Idle.** The bottom card says "Tap a pin to check it or move it." A legend shows a check for Confirmed and a clock for Waiting to save. The count reads "Checked today: N of M spots". Today is America/Phoenix. N is spots whose confirmation time falls on that day. M is the pins on the map. The check badge is a green circle with a white check, from `admin_spot_checks`, not from a public column. A clock badge is local: the spot is in the queue. The clock replaces the check until the save lands. No badge means not checked today. The sheet's line is separate: "Last checked Nov 12 by Eric" or "Not checked yet".

**Pins.** Every spot is drawn at full strength, the normal terracotta pin with a white ring (about 60dp, 72dp when selected, with an ink ring). A white name chip with an ink border sits under each pin ("Ocotillo 2"), because the same number is used on different plants. Chip text does not grow with the phone's text size. The sheet carries the name that does grow. Badges sit at the pin's top-right. Color is never the only signal.

**North-up.** Rotation is locked and the bearing is north for the whole mode, so Up on the pad is north on the map. Pinch zoom stays. Entering the mode asks for location permission once, in plain language, because "Use my current location" needs it. The "You" dot shows when permission is already granted.

**Spot sheet.** Tap a pin. There is no long-press. The sheet header is the number, "Ocotillo · Spot 2", and the place line. Buttons are full width, at least 58dp, icon plus words, and the sheet scrolls when text grows. They never shrink below 56dp.

1. "Position confirmed" (green, check). Saves a check, toasts "Spot 2 confirmed", and turns the badge into a check. The screen reader hears "Spot 2 confirmed".
2. "Move pin" (sky, four-way arrows). Opens move mode.
3. "Use my current location" (white, sky border, target). Opens move mode with the center already on a fresh high-accuracy fix, the readout showing the distance, and a line "GPS accuracy ±6 m". If accuracy is worse than ±15 m, it adds "GPS is weak here. Check the pin before saving." `readDeviceFix` does not return accuracy. When the only fix has no accuracy number, the line is "GPS accuracy unknown" and the weak-GPS sentence is shown. The app does not invent a number.
4. "Undo last move", only for a move this admin made in this visit, as described above.
5. "Close".

**Move mode is a fixed center pin.** The selected pin stays in the center of the map area. The admin pans the map under it. The saved coordinate is that visual center when Save is tapped, unprojected from the map rectangle above the bottom panel. It is not `getCenter()` if padding would place the camera center under the panel. The pin is 72dp with an ink ring and four crosshair ticks (ink with a white outline). The original point is a dashed ink circle and a "Was here" chip, drawn in the canvas. Move mode opens near zoom 18–19 on the current point, with a scale bar ("5 m").

Under the sky bar, a white instruction says "Drag the map or use the arrows. The pin stays in the center." At text scale 1.5 and above it shortens to "Pin stays in the center."

The bottom panel is solid sand with an ink top rule.

- Arrow pad: Up, Left, Right, Down. Each cell is 64dp at 1x, sky, with an arrow and the word. A tap steps once and pans the map so the pin stays centered. Holding repeats every 400 ms. That is an ordinary key repeat, not a hidden gesture. Words cap at 1.6x. At text scale 2.0 the cells widen to fill the row. The spoken label is "Move pin north 5 meters" (and east, south, west). The visible words stay Up, Right, Down, and Left because the map is north-up.
- The center cell is a live region: "Moved 3 m", the straight-line distance from the start, rounded to whole meters. It is "Moved 0 m" at the start. The pin's description is "Spot 2, Ocotillo, being moved. Moved 3 meters from where it was."
- Step size is "1 m | 5 m | 20 m". The default is 5 m and it is remembered. The selected option is ink-filled with white text, plus a check at 1x or an underline at 2.0. The spoken label is "Step size 5 meters, selected". At 1x the choices sit in a column beside the pad. At 1.5x and above they are a full-width row under the pad. One meter is coarser than the 0.1 m stored by `numeric(10,6)`. The step math is a pure function next to `distanceMeters`.
- Cancel (white, ink border) and Save (green, check) are at least 56dp. Save stays disabled until the readout is greater than 0 m.

The map area stays at least about 180dp tall. On a shorter phone the panel scrolls and Cancel and Save stay pinned.

**Saving.** Save becomes a sand-darker box with a spinner and "Saving…". Arrows, steps, and Cancel are disabled, and the map does not pan. The screen reader announces "Saving". If the RPC has not finished in 15 seconds, the screen switches to the error state and the edit is kept. A response that arrives after that still counts: a success becomes the saved state, and a rejection becomes the matching error. Try again reuses the `request_id` when the pin was not moved again.

**Saved.** The map returns to field check. The pin is at the new point with a check badge. The toast described above is shown.

**Error.** The admin stays in move mode and the pin stays where they put it. A white box with a 4dp terracotta border and a warning icon says "Couldn't save. Check your connection." Save becomes "Try again" (terracotta). Cancel still discards. The arrows still work. The box is announced as an alert. If the server says `not_admin`, the words are "You're not signed in as team. Sign in again." with a Sign in button. A `spot_changed` result uses the conflict sentence above.

## Offline queue

The map works from the cached catalog while offline. A banner under the sky bar says "You're offline. Changes will save when you're back online." Confirm, move, and undo are stored instead of failing. The queue is one item per spot id, in the order the admin made them, with status `pending`, `saving`, or `failed`, the base coordinates, the destination, the source, `allow_far`, the `request_id`, and timestamps. It survives a restart. It is not the catalog cache.

A queued pin gets the clock badge and an ink "Waiting to save" chip under its name chip. The sheet shows "Waiting to save (offline)". "Undo last move" on a not-yet-sent item removes or reverses that item and does not call the server.

When the connection returns, the phone sends the queue in order, one at a time. Each success swaps the clock for a check and announces "Spot 2 saved", then refreshes the catalog. A rejection stays in the sheet as the error box, with the edit kept. Sign out leaves the queue on the device, tagged with that admin's user id, and flushes it the next time the same person is signed in. A different team sign-in does not send it. Sign out while items are waiting says they will save the next time this team member signs in.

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
| Move farther than 50 m without `allow_far` | `too_far`, no audit row |
| Same move with `allow_far`, including a 120 m move | saved |
| Same `request_id`, same destination, sent twice | one audit row, revision bumped once, second call returns the first result |
| Same `request_id` with a different destination | `request_mismatch`, no second write |
| `base_lat` / `base_lon` differ from the stored point | `spot_changed`, no audit row |
| Move source other than `drag`, `arrows`, or `gps` | `bad_source` |
| Direct `UPDATE` of `lat` without the setting (importer path) | guard sets `pending` and clears `owner_ok_*` |
| Undo of this admin's move, spot still at that destination | previous coordinates restored, new audit row, revision + 1 |
| Undo after another admin moved the spot | `spot_changed` |
| Undo when that `request_id` was never saved | `nothing_to_undo` |
| `admin_spot_checks` | display name, no email column in the payload |
| Catalog cache with the same plant and photo counts, a new revision, and a new latitude | cache replaced |
| Cache whose revision matches the server | four-table download skipped, coordinates kept |
| Failed revision read | full download, same as today |
| Cache versus bundle with the same counts and a different spot signature | bundle wins when the fetch fails |
| App source and the release bundle | no admin email, no audit row, no service-role key |
| Arrow label helper | "Move pin north 5 meters" for Up at a 5 m step. East, south, and west match Right, Down, and Left |
| Queue helper | one item per spot; a pending undo removes an unsent move; a retry keeps the `request_id` until the pin changes; a restart still has the item; a second user id does not flush the first queue |
| 15-second timer | saving becomes the error state and the draft coordinates are still there |

A source test can assert the migration file still says `DRAFT` and that this plan links to it, so a later apply is a conscious edit. UI tests for these screens stay outside `src/app`. They follow the existing map unit tests. The spoken labels, the 50 m gate, the step math, and the queue are pure functions and can be tested without a device.

## Rollout

1. Eric answers the open questions. The draft SQL is edited if the email or the display name changes.
2. Apply the migration to qcw-staging only, with explicit approval. Then insert Eric's email and display name into `field_admin.admin_emails` and invite that user on staging. Confirm the trigger created `field_admin.admins` and did not add anyone else.
3. Point a staging app build at staging. Walk one pin: confirm, pan the map under the center pin, use the arrows, use current location, save, undo from the toast, and pull to refresh on a second phone. Turn the network off and confirm a clock badge, then turn it on and confirm the check badge. Confirm the public REST response still omits `private_note` and the audit schema.
4. Production apply is a separate approval from Eric. It is the same SQL. It does not touch storage policies. The production uploader is not added to `admins`.
5. The app release that contains the sign-in screen and the revision check ships after production has the column. Older apps ignore the column and keep doing a full download, so they still see moved pins once a refresh succeeds.

## Effort

This is one feature with a hard server boundary, a center-pin map mode, and a small offline queue. It is not a new catalog.

- The database shape is the draft SQL in this change: private schema, five wrappers, request ids, the guard exception, and one public integer. Applying and inviting Eric is a short follow-up after approval.
- Auth is a new module outside `src/app`, the Team sign-in screen, and the last row of About. Dependencies, when implementation starts: `@supabase/supabase-js` and `expo-secure-store`, installed with `npx expo install`.
- The map is the largest client change. Field check is a mode of the existing WebView: north-up, name chips, a fixed center pin, and the arrow pad. The 50 m dialog, step math, spoken labels, and the queue are pure functions with unit tests.
- The cache fix is local to `remoteCatalog.ts` and its existing test file.
- Role tests are a rolled-back SQL script plus the catalog and queue tests above.

The risky pieces are the guard exception (a move must stay published), the camera center (the saved point has to be the crosshair, not a point hidden under the panel), and the queue (a retry must not move a pin twice, and a second admin's move must win the conflict). The revision integer is the small piece that makes a coordinate-only edit visible to everyone else.

## What the UX spec settled

These were open in the first draft. The 12 Nov 2026 screens decide them:

- The entry is the "Team sign-in" row. The method behind that screen is the six-digit email code in this plan.
- The session stays until Sign out. The refresh token is in the encrypted store. Field check does not add Face ID.
- Move mode starts from "Move pin". The pin stays fixed in the center and the map pans under it. Rotation stays locked north-up.
- Arrow steps are 1 m, 5 m, and 20 m. The default is 5 m and it is remembered. Holding a button repeats every 400 ms.
- Any move over 50 m asks before it saves. "Go back" is the safe choice. There is no extra 500 m server stop.
- A saved move counts as "Position confirmed".
- Undo is the 10-second toast, then "Undo last move" in the sheet until the admin leaves field check.
- Offline edits queue and show a clock. They are not rejected for lack of a network.

## Open questions for Eric

1. Which email should receive the sign-in code? The About screen lists `quailcreekwonder@gmail.com`. Confirm that address, or send a different one. It will be stored only in `field_admin.admin_emails` on the server, in a follow-up statement, not in this draft and not in the app.
2. What display name should the sheet use in "Last checked Nov 12 by …"? The mockups say Eric. A blank name is shown as "Team member". The email is not shown there.
3. Staging has no `photo_spots` view and no `photos.location_id`. Production does. Should the existing photo-spot migration be applied to staging before field-check testing? This draft does not do that.
4. When `yard_spots_publishable` is turned on later, a field-check move of a yard pin keeps it approved and keeps owner consent. Direct edits and the importer still clear consent and set the spot back to pending. Is that the rule you want?
5. Adding another admin later: is a private insert of their email and display name enough for v1, with no screen for it?
