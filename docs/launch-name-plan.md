# Launch name

This release candidate changes only the home-screen label. iOS `CFBundleDisplayName` and the Android `app_name` written by `plugins/withLauncherLabel.js` are `Wendalong`. `expo.name` stays `Quail Creek Wonder`. The slug, bundle id, package, version, Android `versionCode` 46, and iOS build 21 stay as they are. In-app text is unchanged in this build.

`Wonder Walk` is dropped. It is not a name for the icon, the header, About, or any other string.

The short form `Wend` is a pending third-party mark. Do not use it as a label, a name, or a string, and do not shorten `Wendalong` anywhere.

## Launch-build copy, not this build

A later build changes the words inside the app. This document does not make that change.

The app name is `Wendalong`, with no community in it. `expo.name`, the App Store name, the Play Store name, the About title, and the privacy-policy wording all use `Wendalong`. Do not write `Wendalong: Quail Creek` in any of those places. The in-app header `Wendalong · Quail Creek` is not the app name. It is the current-community indicator, and it stays.

| Surface | Today | Launch build |
| --- | --- | --- |
| Home-screen label | `Wendalong` | `Wendalong` |
| In-app header | Page titles such as Plants Near Me, Map, Browse, and Saved. There is no brand line yet. | `Wendalong · Quail Creek`, the current-community indicator. Not the app name. |
| About card title | `Quail Creek Wonder` in `src/app/about.tsx` | `Wendalong` |
| About screen title | `About This App` | `About This App` |
| Disclaimer | Not on the About screen today. | Keep a line that this is not an official Quail Creek app. Add it if it is still missing, and do not drop it when the title changes. |
| Tagline | `Every walk, a little more wonder.` | Unchanged unless a later note says otherwise. |
| `expo.name` | `Quail Creek Wonder` in `app.json` | `Wendalong`. No community in the name. Slug, bundle id, and package stay. |
| Store name | Set in App Store Connect and Play Console, not in this repo. | `Wendalong`. Not `Wendalong: Quail Creek`. |

## expo.name

The launch build sets `expo.name` in `app.json` from `Quail Creek Wonder` to `Wendalong`. That string is the app name alone. It does not include Quail Creek.

Leave these identifiers as they are. The name change does not create a new app or a new EAS project:

- `slug` stays `quail-creek-plants`.
- `extra.eas.projectId` stays `f2dc480b-0b75-4f05-9f5b-11c7431af404`. EAS builds and updates stay on that project.
- `ios.bundleIdentifier` stays `com.ear68.quailcreekwonder`. App Store Connect matches the binary to the existing app by that id. The public store name is `Wendalong`. It is typed in App Store Connect. `expo.name` does not set it, and it is not `Wendalong: Quail Creek`.
- `android.package` stays `com.ear68.quailcreekwonder`. Play Console matches the binary to the existing app by that package. The public store name is `Wendalong`. It is typed in Play Console. `expo.name` does not set it, and it is not `Wendalong: Quail Creek`.
- `version` stays `1.0.1`. Android `versionCode` stays 46. iOS `buildNumber` stays 21. This name change does not bump them.
- `scheme` stays `quailcreekplants`. The feedback address stays `quailcreekwonder@gmail.com`.

`expo.name` does change the generated iOS `CFBundleName`, the default Android label before `plugins/withLauncherLabel.js` runs, the name shown for the project in Expo Go and on the EAS build page, and the web document title. The home-screen label stays `Wendalong` because `CFBundleDisplayName` and the Android plugin already set it. `Wendalong` fits the short `CFBundleName` limit.

Update `src/appConfig.test.ts` with that name. The ABI prebuild stub is `{ name: "Quail Creek Wonder", slug: "quail-creek-plants" }`. The name becomes `Wendalong`. The slug in that stub stays `quail-creek-plants`. The same file also expects these `app.json` permission sentences, which still say the old product name and should change in the same build:

- `Quail Creek Wonder does not use motion data. This message is required by a built-in software library.`
- `Quail Creek Wonder uses your location to show the plants closest to you.`

Those sentences are `NSMotionUsageDescription`, `NSLocationWhenInUseUsageDescription`, and `locationWhenInUsePermission`. After the edit, the three expects in `src/appConfig.test.ts` use `Wendalong` in place of `Quail Creek Wonder`.

`src/launcherName.test.ts` currently expects `exp.name` to be `Quail Creek Wonder`. That expect becomes `Wendalong`. The home-screen asserts stay `Wendalong`. The plugin comment in `plugins/withLauncherLabel.js` that says `expo.name` stays `Quail Creek Wonder` is updated to say it is `Wendalong`.

## About title

`src/app/about.tsx` shows the card title `Quail Creek Wonder`. The launch build changes that string to `Wendalong`, the app name alone. It is not `Wendalong: Quail Creek`. The screen heading stays `About This App`. Add the not-an-official-Quail-Creek-app sentence in that card if it is still missing, and keep the rest of the About copy, including `quailcreekwonder@gmail.com`.

`src/__tests__/about.test.tsx` does not assert the card title today. The test named `uses the Quail Creek Wonder mailbox and no example address` checks the mailbox. Extend it, or add a test, so the visible card title is `Wendalong`, `Quail Creek Wonder` is gone from that title, and the not-an-official-Quail-Creek-app sentence is present. The mailbox assertion stays.

## In-app header

No screen renders a brand line today. Page titles are Plants Near Me, Map, Browse, and Saved. The launch build adds `Wendalong · Quail Creek` once, in the shared header, rather than pasting it into each tab title. That line names the current community. It is not the app name, and it does not replace `expo.name`, the store name, or the About title. The tab labels Near Me, Map, Browse, and Saved stay. Add a header test for that line, including the middle dot, and assert it is not used as `expo.name` or the About title.

## Privacy policy

This app repo has no privacy-policy page. The policy source is the public site repo `EAR68/quail-creek-wonder-site`, published with GitHub Pages. Editing that repo and letting Pages publish it changes the live policy. That is publishing. Do not do it until Eric says so. This plan does not edit that repo.

Every `Quail Creek Wonder` mention there:

| File | String |
| --- | --- |
| `index.md` front matter | `title: "Privacy Policy: Quail Creek Wonder"` |
| `index.md` heading | `# Privacy Policy: Quail Creek Wonder` |
| `index.md` first sentence | `Quail Creek Wonder ("the app") is a free plant guide for Quail Creek in Green Valley, Arizona.` |
| `_config.yml` | `title: Quail Creek Wonder` |

Each of those four uses `Wendalong` as the app name, so the titles become `Privacy Policy: Wendalong` and `_config.yml` becomes `title: Wendalong`. The first sentence names the app `Wendalong`. Do not write `Wendalong: Quail Creek` in the policy. The contact line `quailcreekwonder@gmail.com` is an address, not the product name. Leave it.

The About card `Your privacy` in `src/app/about.tsx` is in-app copy. It does not say `Quail Creek Wonder`. Leave that card except for the title change above.

## Other leftover mentions

These are not the home-screen label. The launch build updates the product name and leaves the surrounding words.

- `src/data/yardExactSpotCopy.ts`: `Everyone using Quail Creek Wonder will see exactly where this plant is, and that it's in a private yard.` The product name in that sentence becomes `Wendalong`.
- `src/theme/theme.ts`: the comment `Quail Creek Wonder design tokens.` becomes `Wendalong design tokens.`
- `README.md`: the title `# Quail Creek Wonder` becomes `# Wendalong`. The tagline `Every walk, a little more wonder.` stays.
- `scripts/map-soak.sh`: the comment `Android map soak for Quail Creek Wonder.` becomes `Android map soak for Wendalong.`

Do not change `quailcreekwonder@gmail.com`, `com.ear68.quailcreekwonder`, or the slug `quail-creek-plants`.

## Tests to update with the launch build

- `src/appConfig.test.ts`: the prebuild stub name, and the location and motion sentences if those `app.json` strings change with `expo.name`.
- `src/__tests__/about.test.tsx`: the About card title `Wendalong` and the disclaimer sentence.
- A header test for `Wendalong · Quail Creek`.
- `src/launcherName.test.ts`: `exp.name` becomes `Wendalong`. The home-screen label asserts stay `Wendalong`. The short-mark guard stays.
