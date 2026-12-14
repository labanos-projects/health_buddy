# Roadmap

Built step by step. Each step leaves a usable app; later steps build on earlier ones without rework.

| # | Step | Status |
|---|------|--------|
| 1 | **Foundation**: Expo app, on-device SQLite, data model with UUIDs + timestamps, Log / Goals / My data screens | ✅ Skeleton in place |
| 2 | **Apple Health import** (iOS): read workouts, steps, sleep, weight, resting HR, VO2max. Garmin data arrives via Garmin Connect → Apple Health, so no Garmin API and no server | ⏳ |
| 3 | **Export / import / delete**: one open JSON file via the share sheet, merge-on-import, delete everything | ✅ First version in place |
| 4 | **Private cloud backup/sync**: iCloud (iOS) first, stored in the user's own account. Encrypted export file first, real sync later | ⏳ |
| 5 | **The buddy**: history, goals with check-ins, simple trends, nudges | ⏳ |
| 6 | **MCP (opt-in)**: a thin pass-through server that reads from the user's own cloud on demand and never stores data. Clear consent and an easy disconnect | ⏳ |
| 7 | **Android**: Health Connect import + Google Drive app folder (`drive.appdata`, a non-sensitive scope) | ⏳ |

## Next up: getting step 1 onto a phone

1. `npm install`, then `npx expo start` and open in Expo Go for a quick look (or a dev build, see below).
2. `npx eas-cli login`, then `npx eas-cli build:configure` (links the project to Expo).
3. `npx eas-cli build -p ios --profile development` gives a dev build on your iPhone.
4. `npx eas-cli build -p ios --profile production` + `npx eas-cli submit -p ios` sends it to TestFlight,
   using the same Apple Developer account as the cellar app.

There's no app icon yet (the default Expo icon is used). Add `assets/icon.png` + `"icon"` in `app.json` before TestFlight.

Bundle id: `dk.labanos.healthbuddy` (change in `app.json` before the first App Store Connect build if you prefer another).

## Notes for later steps

- **Step 2** needs a dev build (HealthKit isn't available in Expo Go) and a config plugin for the
  HealthKit entitlement + usage strings.
- **Step 4** sync: rows already have UUIDs and `updatedAt`, so "newest wins" merging works. Deletions will need
  tombstones (a `deleted_at` column) before real two-way sync.
- **Step 6** MCP tools should mirror the export format (`readAll`-shaped data), so there's one model everywhere.
