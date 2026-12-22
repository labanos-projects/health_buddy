# Health Buddy

A privacy-first health & fitness buddy app for iOS and Android (Expo / React Native).

Users' health data stays on their phone and, optionally, in their own cloud. There's no server that
holds it. See [docs/PRIVACY.md](docs/PRIVACY.md) for the principles and [docs/ROADMAP.md](docs/ROADMAP.md) for the plan.

## Stack

- Expo SDK 58, React Native, TypeScript, Expo Router (`src/app/`)
- `expo-sqlite` for on-device storage (`src/data/`)
- `expo-file-system` + `expo-sharing` + `expo-document-picker` for export/import
- `@kingstinct/react-native-healthkit` for reading Apple Health (`src/health/`)

## Structure

```
src/app/          screens (Expo Router): tabs Overview, Exercise (stack: workout, play, compose), Goals, Games (stack: sudoku, quick-look), More (stack: trends, log, health, garmin, backup, data)
src/data/schema.ts  types + SQLite migrations (append-only)
src/data/db.ts      opens/migrates the database
src/data/repo.ts    reads/writes
src/data/exportImport.ts  open JSON export, merge-on-import
src/health/         Apple Health import (appleHealth.ts) and sleep-night logic (sleep.ts)
src/garmin/         Garmin export import: zip reader (zip.ts), parser (parse.ts), on-device glue (importGarmin.ts)
src/games/          brain games: list of games (games.ts), Sudoku engine (sudoku.ts), Quick Look (quickLook.ts), saved games and game goals (plays.ts)
src/workouts/       exercises and ready-made workouts (library.ts), steps for the player (model.ts), composer, pictures, sound cues
src/lock/           optional app lock (Face ID / Touch ID / passcode)
src/week/           weekly check-in: numbers (gather.ts), rules and wording (review.ts)
src/ui/theme.ts     shared styles
```

## Develop

```bash
npm install
npx expo start         # dev server
npm run typecheck
```

Use `npx expo install <pkg>` to add packages (picks SDK-compatible versions).
