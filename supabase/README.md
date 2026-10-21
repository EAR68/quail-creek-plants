# The plant list, for later

This is groundwork. It is not turned on.

The app on your phone does not use any of this yet. The tester build is unchanged. No account has been created. Nothing here is on the internet, and nothing has been paid for.

The idea, when you say yes later, is that plant facts and photos can live in an online list. Phones would download a public copy and keep it for walks with no signal. A fix to a description would not need a new app. That step is not built yet.

## The four lists

A database is a set of linked lists. These are the lists:

- **Plants.** One row for each plant: the name, the description, care notes, and the other words already in the app.
- **Photos.** One row for each picture, and which plant it belongs to.
- **Spots.** One row for each place a plant grows. The exact map point stays in this private list.
- **Publishes.** One row each time a public copy is made, so an earlier copy can be found again.

## What stays private

Some spots are fine to show exactly. A plant on a path or in a common area keeps its exact map point, so someone can stand next to it and name it.

A **pending** spot still needs your check. It is not published. A brand-new spot added in the database starts as pending. The public role in the database cannot read a pending spot.

A **private yard** is a label on the spot. It does not move the map point. You cannot approve a private yard until `owner_ok_at` is set. That is the record that someone agreed. `owner_ok_by` is the name of who agreed. That name stays in the private list. It is not written into the public file, and the public role cannot read it.

The public role cannot read a private-yard spot, and the public copy leaves those spots out, until `yard_spots_publishable` is turned on. That switch starts off, and it stays off until the app shows the yard chip. When the switch is on, an approved private yard uses the exact latitude and longitude, the same as a path or a common area. The public file also says the spot is a private yard, so the app can show: 🏡 Private yard · Please view from the path

A spot has two notes. `public_note` is the location line from the catalog, such as "Quail Creek, Sahuarita AZ; average of 3 photos". The public file publishes that line as `note`, so the plant page keeps it. `private_note` stays private. It is not written into the public file, and the public role cannot read it. Import fills a note only when that note is empty, so a line someone edited by hand is kept. The plant's own description, care notes, and the other words already in the app are still part of the public copy.

`species_unconfirmed` is its own true or false column. The public file includes it, so the app can show it later. The created and updated times of a spot stay out of the public file, and the public role cannot read them. The created and updated times of a plant are the same: the public role cannot read them.

Supabase sometimes creates `public.rls_auto_enable()`. The later migration takes execute away from the public roles when that function is already there, and skips the revoke when it is not.

The phone app does not read these lists. Later it would read only the published copy.

## The warning before a yard is added

There is no add-plant screen yet. You and the Curator add plants in the table editor. Before a yard plant is approved, the person adding it must see this warning. The same words live in one place in the app code, so a later screen can show them without rewriting them. Import prints the warning when a file contains a yard spot. The same warning is the column comment on `private_yard` and on `owner_ok_at`, so the table editor shows it too.

**This shares the exact spot**

Everyone using Quail Creek Wonder will see exactly where this plant is, and that it's in a private yard.

Only continue if it's your yard, or the owner said it's okay.

When that person continues, set `owner_ok_at` to the current time and `owner_ok_by` to their name. Then you can approve the spot.

## What the current plants do

The plants already in the app are paths and common areas that people can already see. Importing a catalog leaves every spot **pending**. A spot is not approved just because the file says so.

Every spot in the file needs an id, such as `lantana-1`. If one is missing, import stops and names the plant and that spot's position, starting at 1. It does not invent an id from the order of the spots. Running the import again keeps the same id.

Approve spots by those ids, or approve every spot that is not a private yard:

`npm run import-catalog -- --source /workspace/plants/plants.json --approve lantana-1,ocotillo-1`

`npm run import-catalog -- --source /workspace/plants/plants.json --approve-all-non-yard`

`--approve-all-non-yard` skips a spot the database already marks with `private_yard`, even when the file says `private_yard: false` or leaves that field out. A path or common-area spot in the same file is still approved. The file cannot clear a yard flag. Only an explicit command can:

`npm run import-catalog -- --source /workspace/plants/plants.json --clear-yard lantana-1`

`--clear-yard` clears the yard flag and `owner_ok_at` and `owner_ok_by`. The spot stays pending, including when the same command also has `--approve-all-non-yard`. Approve it in a later run. Import also stops when a spot id is listed more than once, or when that id already belongs to a different plant. Nothing from that import is kept.

`--source` is the catalog file. Leave it off to use the bundled `catalog/plants.json`. A species-unconfirmed flag is saved in the `species_unconfirmed` column. The catalog's location text is saved as `public_note`. A `private_note` in the file is saved only when that private note is still empty.

Running the import again will not take an approval away. It also will not undo a later choice to mark a spot pending or as a yard. It will update the words, such as a description. It will not replace a `public_note` or `private_note` that already has text. It will not delete a spot you added by hand. A spot is matched by its id. Changing its latitude or longitude updates that same row, clears `owner_ok_at` and `owner_ok_by`, and sends it back to pending, including while it was still pending. `owner_ok_at` cannot be a future time, and `owner_ok_by` cannot be blank when `owner_ok_at` is set.

## Making a public copy

Publish reads the private lists and writes a numbered folder:

- `plants.json` is the public plant list.
- `manifest.json` is a short table of contents: the version, the date, who published, and a fingerprint for the list and each photo.
- `photos/` holds the pictures for that version. Each one is re-encoded so GPS, EXIF, and other metadata are gone. Preparing the app's photos with `npm run import-photos` strips that metadata from any file in `assets/plants` that still has it.

Path and common-area spots stay exact. Pending spots are left out. A private yard without `owner_ok_at` cannot be approved. Approved private yards are left out of `plants.json` while `yard_spots_publishable` is false. When that flag is true, an approved private yard stays exact and the public file marks it with `private_yard`. The public file includes `public_note` as `note` and includes `species_unconfirmed`. It does not include `private_note`, the name of who agreed, or the created and updated times.

There is no Publish button in the app. Nothing is uploaded.

## What you do not need to do now

You do not create an account. You do not install a database. You do not run a command. When you want this for real, you create the account yourself, in your own name, and a helper connects it. The powerful password stays off the phone. The app would only ever get a public key, and the locks above limit what that key can see.

## Checking this on a computer

`npm test` needs PostgreSQL on the same computer. It does not need a Supabase account, a password, or an internet connection.

The tests connect through the local socket `/var/run/postgresql` as the person who is logged in. That login needs a database role that can create databases. The tests run `createdb` and `dropdb` themselves, make a temporary database, and delete it when they finish.

On Ubuntu, `apt install postgresql` installs that release's default PostgreSQL. On Ubuntu 22.04 the default is version 14. Start the installed version, or install the `postgresql-16` package when you want version 16.

```bash
sudo apt install postgresql
pg_lsclusters
sudo pg_ctlcluster "$(pg_lsclusters --no-header | awk 'NR==1 {print $1}')" main start
sudo -u postgres createuser -s "$USER"
sudo -u postgres createdb "$USER"
```

`pg_lsclusters` prints the installed version in the first column. Use that number with `pg_ctlcluster`. To install version 16 by name:

```bash
sudo apt install postgresql-16
```

Then start that installed version the same way.

In this project:

```bash
npm test
```
