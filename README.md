# Quail Creek Plants

This is a free phone app for people who live at Quail Creek, in Green Valley, Arizona. It helps you name the plants you see on a walk.

You do not need an account. There are no ads. The app does not collect information about you.

The plant facts are saved in the app, so you can read them without internet. The street map needs a connection. If you are offline, you still get a list of places.

## Try it on your phone

You need your phone and a computer on the same Wi-Fi. You do not need an Apple developer account or a Google Play account. The app is not in the stores. You open it with the free Expo Go app.

### On your phone

1. Install **Expo Go**. It is free.
   - iPhone: open the App Store, search for Expo Go, and install it.
   - Android: open the Play Store, search for Expo Go, and install it.
2. If you already have Expo Go, open the store and update it. This app needs a current Expo Go.

### On the computer

1. Install Node.js if the computer does not have it. Go to [https://nodejs.org](https://nodejs.org) and download the LTS version. Open the file and accept the usual choices.
2. Open the Terminal (Mac) or Command Prompt (Windows). This is the window where you type commands.
3. Go into this project folder. Type `cd`, then a space, then drag the folder into the window, and press Enter.
4. Type this and press Enter. Wait until it finishes.

   ```bash
   npm install
   ```

5. Type this and press Enter.

   ```bash
   npx expo start
   ```

6. A QR code appears in the window.

### Open it

1. The phone and the computer must be on the same Wi-Fi.
2. iPhone: open the Camera app and point it at the QR code. Tap the banner. It opens in Expo Go.
3. Android: open Expo Go and tap Scan QR code.
4. The first time can take a minute.

Leave that computer window open while you use the app. If you close it, the phone cannot load the app.

If the QR code does not work, check the Wi-Fi. Then press Ctrl+C in the computer window and run `npx expo start` again. If Expo Go says the project is for a different version, update Expo Go from the store.

You can say no if the phone asks to use your location. The app still works.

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

## Checks

These commands are for someone comfortable with the computer:

```bash
npm test
npm run typecheck
npm run lint
```

`npm test` checks that the plant list is read correctly and that search can handle a typo.
