# Health Buddy: notes for coding agents

Expo / React Native app (Expo SDK 58). Mobile-first, iOS first, Android later.

## Project rules

- **Privacy first** (read docs/PRIVACY.md): health data is stored on-device (`expo-sqlite`) and optionally in the
  user's own cloud. Never add code that sends health data to a server we run, except an explicit opt-in pass-through.
- Data model lives in `src/data/schema.ts`. Migrations are **append-only**: never edit an existing one.
- Every row has a UUID `id`, `createdAt`, `updatedAt`, `source`. Keep it that way: sync and import depend on it.
- If you change the model, update the export format in `src/data/exportImport.ts` (bump `EXPORT_FORMAT_VERSION`
  if old app versions can't read the new file) and keep import backwards compatible.
- Roadmap and current step: docs/ROADMAP.md.

## Expo has changed, so don't trust training data

Expo ships breaking changes every SDK release. Before touching an Expo/EAS/React Native API, check the major
version in `package.json` and read https://docs.expo.dev/versions/v58.0.0/ (index: https://docs.expo.dev/llms.txt),
or the `.d.ts` files in `node_modules`.

## Commands

```bash
npx expo install <package>  # ALWAYS use instead of npm add (SDK-compatible versions)
npx expo start
npm run typecheck           # tsc --noEmit
npx expo-doctor
```

Run typecheck before declaring a task done.

## Navigation

Expo Router. Routes live in `src/app/`; every file there is a screen, `_layout.tsx` defines the navigator.
Root = tabs (`expo-router/js-tabs`): Overview (`index`), Exercise, Goals, Games, More. `games/` is a
Stack (list + full-screen puzzle, tab bar hidden while playing). `more/` is a Stack with the settings-like
screens. Icons: Ionicons from `@expo/vector-icons`. Shared UI in `src/components/` and `src/ui/`; non-route code
lives outside `src/app/`.

## Native

- `ios/` and `android/` are generated (Continuous Native Generation). Never edit them by hand: use `app.json`
  and config plugins.
- Expo Go only includes bundled native modules. HealthKit etc. need a development build
  (`eas build --profile development`).
