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

Two kinds of spots stay off the public copy:

- **Pending.** A spot that still needs your check. It is not published. A brand-new spot added in the database starts as pending.
- **A private yard.** You mark the spot as a yard, then choose **blur** or **hide**. Blur replaces the exact point with a nearby approximate point. Hide leaves the spot out completely. If you mark a yard and do not choose, it is hidden. That is the safer choice.

The approximate point is picked **once** and saved. Hiding the spot and showing it again uses that same point. It does not jump to a new place. The point sits somewhere from **50 to 100 meters** away from the real plant. 100 meters is the farthest it goes, until you choose a different farthest distance. A point closer than 50 meters is refused. A point you supply that is farther than 100 meters is refused, and the distance that was measured is saved with the spot. If you move the exact spot, a new approximate point is picked for the new place. The exact yard point is never written into the public file.

The public role in the database cannot read pending spots, and it cannot read a private-yard row at all. The phone app does not read these lists. Later it would read only the published copy.

## What the current plants do

The plants already in the app are paths and common areas that people can already see. The import copies them in as **approved**, with exact points.

If you later mark one of those spots pending, or as a yard, running the import again will not undo that choice. It will update the words, such as a description. It will not delete a spot you added by hand. Changing the map numbers adds a new spot and leaves the old row in place.

## Making a public copy

Publish reads the private lists and writes a numbered folder:

- `plants.json` is the public plant list.
- `manifest.json` is a short table of contents: the version, the date, who published, and a fingerprint for the list and each photo.
- `photos/` holds the pictures for that version.

Path and common-area spots stay exact. Pending spots are left out. A blurred yard shows the saved approximate point and says it is approximate, within the farthest distance you set. That distance is 100 meters until you change it. The public file uses that setting. It does not include how far that point was moved. A hidden yard is left out.

The phone app does not show that a pin is approximate yet. That is Phase 2. Until then, a blurred yard would look like an exact pin on the map, so do not publish yard spots for people to use in the app.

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
