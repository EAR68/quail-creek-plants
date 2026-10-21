# Quail Creek Wonder

Every walk, a little more wonder.

This is a free phone app for people who live at Quail Creek, in Green Valley, Arizona. It helps you name the plants you see on a walk.

You do not need an account. There are no ads. The app does not collect information about you.

The plant facts are saved in the app, so you can read them without internet. The street map needs a connection. If you are offline, you still get a list of places.

## Try it on your phone

You only need your phone. You do not install anything on a computer. You do not pay for an Apple or Google developer account. The app is not in the stores.

1. Install **Expo Go**. It is free.
   - iPhone: open the App Store, search for Expo Go, and install it.
   - Android: open the Play Store, search for Expo Go, and install it.
2. If you already have Expo Go, open the store and update it. This app matches the Expo Go that is in the phone stores right now.
3. Open the preview link you were sent. It is a free tunnel link, so the phone does not have to be on a special Wi-Fi.
   - iPhone: point the Camera at the QR code and tap the banner. Or paste the link into Expo Go.
   - Android: open Expo Go, tap Enter URL, and paste the link.
4. The first open can take a minute. If the phone asks to use your location, you can say no. The app still works.

Leave the preview running while you look. If you close it, the phone cannot load the app. If Expo Go says the project is for a different version, update Expo Go from the store.

The link is made with `npx expo start --tunnel`. That is a free Expo Go session. It does not need a paid account. You do not run that command, and you do not install Node or anything else on a computer to open the app.

A saved preview on Expo’s servers would need someone to create a free Expo account. This project does not create one. The tunnel link is the way that stays free and needs no new account.

## What is in the app

- **Near Me** lists the plants closest to you, after you allow location. You can say no. The list still works, without distances.
- **Map** shows pins around Quail Creek. Tap a pin for a short card, then open the plant. Use Show list if the map cannot load.
- **Browse** lists every plant. You can search by name, even with a small spelling slip, and filter by type, family, and life cycle.
- **Favorites** saves plants on this phone. There is no account.
- **About** is at the bottom of Near Me. Photos by Eric Rosenberg.

## Photos

Photos by Eric Rosenberg.

The pictures in the app right now are labeled placeholders. They are not the real photos. The word PLACEHOLDER is written on each one.

To put the real photos in:

1. On the computer, make a folder named `photo-originals` inside this project.
2. Copy the photos into that folder. Each file must use the name listed in `catalog/plants.json`, such as `ocotillo_1_habit.jpg`. JPEG or PNG works best.
3. In the same command window, type:

   ```bash
   npm run import-photos
   ```

4. Run `npx expo start` again.

That makes a large picture and a small thumbnail. The phone originals are not put into the app, and the location stored inside the photo file is not copied.

## Adding a plant

The plant list is a file named `catalog/plants.json`. The rules for each field are in `catalog/README.md`. Empty notes, and any note that says a reliable source was not found, are hidden in the app.

After you change the file, run `npm run import-photos` if there are new pictures, then start the app again.

## A later online list

The phone app still uses the plant list saved inside it. Nothing has been put online, and no account has been created.

There is a private copy of that list prepared for later, described in plain words in `supabase/README.md`. Pending spots and exact private-yard locations stay out of any public file. The app does not read it yet.

## Checks

These commands are for someone comfortable with the computer:

```bash
npm test
npm run typecheck
npm run lint
```

`npm test` checks that the plant list is read correctly, that search can handle a typo, and that pending spots and exact private-yard locations stay out of a public catalog copy. That last check uses PostgreSQL on the same computer. The setup is in `supabase/README.md`. It does not contact the internet.
