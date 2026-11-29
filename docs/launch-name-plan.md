# Launch name

This release candidate changes only the home-screen label. iOS `CFBundleDisplayName` and the Android `app_name` written by `plugins/withLauncherLabel.js` are `Wendalong`. `expo.name` stays `Quail Creek Wonder`. The slug, bundle id, package, version, Android `versionCode` 46, and iOS build 21 stay as they are. In-app text is unchanged in this build.

`Wonder Walk` is dropped. It is not a name for the icon, the header, About, or any other string.

The short form `Wend` is a pending third-party mark. Do not use it as a label, a name, or a string, and do not shorten `Wendalong` anywhere.

## Launch-build copy, not this build

A later build changes the words inside the app. This document does not make that change.

| Surface | Today | Launch build |
| --- | --- | --- |
| Home-screen label | `Wendalong` | `Wendalong` |
| In-app header | Page titles such as Plants Near Me, Map, Browse, and Saved. There is no brand line yet. | `Wendalong · Quail Creek` |
| About card title | `Quail Creek Wonder` in `src/app/about.tsx` | `Wendalong` |
| About screen title | `About This App` | `About This App` |
| Disclaimer | Not on the About screen today. | Keep a line that this is not an official Quail Creek app. Add it if it is still missing, and do not drop it when the title changes. |
| Tagline | `Every walk, a little more wonder.` | Unchanged unless a later note says otherwise. |
| `expo.name` | `Quail Creek Wonder` | Still unchanged until a separate decision. It sets the Gradle project name and the web document title. |

## Files and strings for that later build

- `src/app/about.tsx`: the card title `Quail Creek Wonder` becomes `Wendalong`. Add the not-an-official-Quail-Creek-app sentence in that card if it is not already there, and keep the rest of the About copy.
- The in-app header that should read `Wendalong · Quail Creek`. No screen renders that brand line today. The launch build adds it once, in the shared header, rather than pasting it into each tab title. The tab labels Near Me, Map, Browse, and Saved stay. The screen-reader headers Plants Near Me, Map, Browse, and Saved stay unless the new brand line replaces a visible title on those screens.
- `src/data/yardExactSpotCopy.ts`: `Everyone using Quail Creek Wonder will see exactly where this plant is` still names the old product. Update it only if that sentence is shown as the product name. Leave the permission strings in `app.json` (`NSLocationWhenInUseUsageDescription`, `NSMotionUsageDescription`, and `locationWhenInUsePermission`) until `expo.name` changes. They say `Quail Creek Wonder` on purpose today.
- Do not change `quailcreekwonder@gmail.com`, `com.ear68.quailcreekwonder`, or the slug `quail-creek-plants` as part of the display-name change.

## Tests to update with the launch build

- `src/__tests__/about.test.tsx`: assert the About card title is `Wendalong`, that `Quail Creek Wonder` is gone from that title, and that the not-an-official-Quail-Creek-app sentence is present.
- A header test for the new brand line `Wendalong · Quail Creek`, including the middle dot.
- `src/launcherName.test.ts` already requires the home-screen label `Wendalong` on iOS and Android, requires `expo.name` to stay `Quail Creek Wonder`, and fails if any scanned string is only the short mark. Extend it when the in-app strings change so those new strings are the full name.
- `src/appConfig.test.ts` still expects the location and motion copy to say `Quail Creek Wonder`. Leave those expectations until that copy changes.
