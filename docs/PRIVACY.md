# Privacy principles

These are design rules for the code, not legal text.

1. **Health data never lives on our servers.** It's stored on the user's phone and, if they choose,
   in their own cloud account (iCloud / Google Drive). Our backend, if any, only handles non-sensitive things.
2. **Zero-setup by default.** Privacy must not require tech skills. Local storage works out of the box;
   cloud backup is one tap with an account the user already has.
3. **The user can always take everything out.** One open, documented JSON format (`health_buddy_export`),
   available from the app at any time, importable again on any device.
4. **The user can always delete everything**, in one place, with a clear warning.
5. **Anything that sends data elsewhere is opt-in and explained** (MCP / AI agents, future integrations).
   Pass-through only: never store health data on the way.
   In use today: the workout composer (`src/workouts/compose.ts`). It sends only the text the user typed to
   our service on Google Cloud Run (`fitness_buddy` repo), which passes it to Google's Gemini and stores nothing; asked once, before first use. Exercise pictures
   are downloaded from the same server, all built-in ones at once, so it can't tell which workouts someone does.
   The optional app lock (`src/lock/`) is local: the phone checks Face ID, Touch ID or passcode and only answers yes or no.
6. **Collect only what a feature needs.** Request health permissions per data type, not "everything".

Why it matters: under GDPR, health data is a special category (Art. 9). Not holding it keeps
both the users and the project safe.
