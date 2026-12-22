# Roadmap

Built step by step. Each step leaves a usable app; later steps build on earlier ones without rework.

| # | Step | Status |
|---|------|--------|
| 1 | **Foundation**: Expo app, on-device SQLite, data model with UUIDs + timestamps, Log / Goals / My data screens | ✅ Skeleton in place |
| 2 | **Apple Health import** (iOS): read workouts, sleep (with stages), weight, resting HR, VO2max. Garmin data arrives via Garmin Connect → Apple Health, so no Garmin API and no server | ✅ 0.2.0. Daily steps come from the Garmin export (0.3.0) and, for days it doesn't cover, Apple Health (0.14.2) |
| 2b | **Garmin export import** (0.3.0): pick the zip from Garmin's "Export your data" email; activities, golf rounds (course, strokes, Stableford, handicap), sleep, steps, resting HR, weight, VO2max. Only the needed JSON files are read from the zip, on the phone. Same workout from Apple Health and Garmin is stored once | ✅ |
| 2c | **Garmin Personal API (Peter's own data)**: `tools/garmin_personal_api.py` runs on a Mac, reads the key from the Keychain, pulls activities, sleep, steps, resting HR, weight, VO2max and writes a Health Buddy import file to iCloud Drive. Golf isn't in the Personal API (export only) | ✅ script; first run pending |
| 3 | **Export / import / delete**: one open JSON file via the share sheet, merge-on-import, delete everything | ✅ First version in place |
| 4 | **Private cloud backup**: daily automatic (opt-in) backup of the open JSON export to the user's own iCloud Drive (`react-native-cloud-storage`, Documents scope, visible in Files), newest 3 kept, restore merges. Real multi-device sync later | ✅ 0.4.0 |
| 5 | **The buddy**: (a) Trends for sleep and steps: 30 days / 12 months / all years, own long-term average as reference, best year, last 30 days vs last year ✅ 0.5.0; (b) goals that track themselves: sleep / steps (weekly average) and activity days per week (days, not activities; golf also counts scorecard rounds), target suggested from the last 8 weeks, this week's meter + last 8 weeks hit/miss ✅ 0.6.0; "Pulse up": minutes/week of sessions with average HR >= 70% of max (220 - age), device-neutral (avg HR from Apple Health samples, Garmin export, Personal API) ✅ 0.8.0 (replaces the Garmin-intensity-minutes goals of 0.7.0); habit goals: anything answered yes/no ("No sugar", "Back stretches") every day / every N days for a set length, daily check-in on Overview and Goals (today + an unanswered yesterday), dots per day/round, streak, extend when finished ✅ 0.10.0; (c) weekly check-in ✅ 0.16.0: Mondays, last full week against goals and own 8-week normal, one good thing, one rule-based suggestion to accept or skip (tip, lower or raise a goal), focus shown on Overview and followed up the week after (`src/week/`). Brain games ✅ 0.12.0: Games tab with Sudoku (made on the phone, 3 levels, always solvable by logic, hints that explain, no ads); a "Brain game" goal is a habit goal that solving a puzzle checks off. Quick Look ✅ 0.13.0: speed-of-processing training (moon + star flash, adaptive flash time, 3 scenes, 10-minute sessions), same principle as the ACTIVE trial's speed arm but our own untested version, so no medical claims in the app; refresher reminder 1 and 3 years after a run. More games: add to `src/games/games.ts`, add an engine in `src/games/`, reuse `game_plays`. Habit reminders ✅ 0.11.0: local notifications only (`expo-notifications`, no push/server), default 20:30, planned per day for 14 days so answered days and done rounds get none, neutral lock-screen text unless names are turned on, Yes/No buttons when one habit is due, "finished, extend?" the day after the end; permission asked when the first habit is created; More → Reminders | 🚧 |
| 5b | **Exercise** (from Fitness Buddy) ✅ 0.14.0: Exercise tab (Trends moved to More); timed workouts (7-Minute HIIT and friends) and workouts in sets and reps with rest between; voice, beeps, pause and skip; edit and save your own; "Make me a workout" via Fitness Buddy's composer on Google Cloud Run (opt-in); a finished workout is logged as a gym or yoga activity. Later: weights per set, workout goals | ✅ |
| 5c | **App lock** ✅ 0.15.0: optional, with Face ID, Touch ID or passcode; covers the app at start, after being away and in the app switcher. No accounts | ✅ |
| 6 | **MCP (opt-in)**: a thin pass-through server that reads from the user's own cloud on demand and never stores data. Clear consent and an easy disconnect | ⏳ |
| 7 | **Android**: Health Connect import + Google Drive app folder (`drive.appdata`, a non-sensitive scope) | ⏳ |

## Getting it onto a phone

- **TestFlight:** Actions → "iOS build → TestFlight" → Run workflow (or push a tag `ios-vX.Y.Z`).
  Builds on Peter's Mac as a self-hosted runner by default (setup: [SELF_HOSTED_RUNNER.md](SELF_HOSTED_RUNNER.md));
  GitHub's Macs (`macos-26`, `macos-15`) can be picked instead.
  Same approach and org secrets as cellar: `expo prebuild` + `xcodebuild`, signed with the App Store Connect API key.
  Version comes from `app.json` (`expo.version`), build number = run number + 100.
  One-time: an App Store Connect app record for bundle id `dk.labanos.healthbuddy`.
- **Quick local look:** `npm install`, `npx expo start`, open in Expo Go.
- **CI:** every push runs typecheck + an iOS bundle build (`.github/workflows/ci.yml`).

The app icon is `assets/icon.svg`; `npm install` generates `assets/icon.png` from it (not committed).

## Notes for later steps

- **Step 2** uses `@kingstinct/react-native-healthkit` (read-only). Imported rows use the HealthKit UUID as id, sleep
  nights a stable id per date, so re-syncing never duplicates. First sync reads 2 years back, later syncs from the last
  sync minus 7 days. HealthKit needs a real build (TestFlight), not Expo Go.
- **Older history:** Garmin only writes to Apple Health from when the connection was turned on; the Garmin export
  import (`src/garmin/`) fills in the years before and any gaps.
- **De-duplication:** workouts match on start time (±3 min), or date + type + duration for rows without a start time.
  Sleep is one night per date and daily measurements one per kind per date; the newest import wins.
- **Step 4** sync: rows already have UUIDs and `updatedAt`, so "newest wins" merging works. Deletions will need
  tombstones (a `deleted_at` column) before real two-way sync.
- **Step 6** MCP tools should mirror the export format (`readAll`-shaped data), so there's one model everywhere.
