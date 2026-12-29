# Standby Passport ✈︎

A personal flight passport PWA for standby travel. It has a 3D globe of every route you've flown, a cleared/bumped log, trips, lifetime stats, visited countries and badges. A separate Countries tab is a full-screen map to mark every country, US state and Canadian province you've ever been to and the year you went, kept by hand and independent of the flight log.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN, for testing on the phone)
npm run build      # production build in dist/
```

## Install on iPhone

Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`. Open **https://caipi314.github.io/ten-months-on-standby/** in **Safari → Share → Add to Home Screen**.

## Accounts and shared config

Anyone with the link can make their own account: **Settings → Cloud sync → Create account** asks for a username and a 4-digit PIN. The app remembers the session, so the PIN is only asked for when you sign in on a new device or after signing out.

Each account's flights, trips and countries are private. The app sends its session token with every request, and row-level security only returns or accepts rows that belong to that user. After 5 wrong PINs the account locks for 15 minutes, and the lock doubles with each further 5 misses (up to 16 h).

There are no per-device keys to paste: the Supabase URL and publishable key are baked into the build from [`.env`](.env.example), and the AeroDataBox key lives server-side in a Supabase Edge Function.

### One-time backend setup

1. Create a free project at supabase.com and run [`supabase/schema.sql`](supabase/schema.sql), [`supabase/migrate-to-pins.sql`](supabase/migrate-to-pins.sql), then [`supabase/migrate-add-countries.sql`](supabase/migrate-add-countries.sql), in the SQL Editor. If you are upgrading from email logins, run [`supabase/migrate-to-usernames.sql`](supabase/migrate-to-usernames.sql) first instead of `schema.sql`. All upgrades keep all existing data. Accounts made before PINs choose their PIN on their first sign-in. Already set up before the Countries tab existed? Just run `migrate-add-countries.sql`; until then, countries are saved on each device but don't sync.
2. Put the Project URL and **publishable** key in `.env` (see `.env.example`). Both are public by design.
3. Deploy the flight lookup proxy with your RapidAPI key (subscribe to **AeroDataBox** on rapidapi.com; the free Basic tier is enough):

   ```bash
   supabase functions deploy flight-lookup --no-verify-jwt
   supabase secrets set RAPIDAPI_KEY=<your X-RapidAPI-Key>
   ```

Data is cached on the device and works offline. Changes sync when you're back online.

## Data

- Airports come from [OurAirports](https://ourairports.com/data/) (public domain). To regenerate them, run `node scripts/build-airports.mjs airports.csv src/data/airports.json`.
- Country shapes come from `world-atlas` (Natural Earth). State and province shapes also come from Natural Earth (public domain); `scripts/build-regions.mjs` regenerates them.
