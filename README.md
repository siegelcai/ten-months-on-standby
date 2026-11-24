# Standby Passport ✈︎

A personal flight passport PWA for standby travel. It has a 3D globe of every route you've flown, a cleared/bumped log, trips, lifetime stats, visited countries and badges.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN, for testing on the phone)
npm run build      # production build in dist/
```

## Install on iPhone

Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`. Open **https://caipi314.github.io/ten-months-on-standby/** in **Safari → Share → Add to Home Screen**.

## Accounts and shared config

Sign-in is just a username (**Settings → Cloud sync**). There are no per-device keys to paste: the Supabase URL and publishable key are baked into the build from [`.env`](.env.example), and the AeroDataBox key lives server-side in a Supabase Edge Function.

To add a person, run this in the Supabase SQL Editor:

```sql
insert into public.users (username) values ('alex');
```

Anyone who knows a username can view and edit that user's flights. There is no password.

### One-time backend setup

1. Create a free project at supabase.com and run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor. If you are upgrading from email logins, run [`supabase/migrate-to-usernames.sql`](supabase/migrate-to-usernames.sql) instead. It keeps all existing data.
2. Put the Project URL and **publishable** key in `.env` (see `.env.example`). Both are public by design.
3. Deploy the flight lookup proxy with your RapidAPI key (subscribe to **AeroDataBox** on rapidapi.com; the free Basic tier is enough):

   ```bash
   supabase functions deploy flight-lookup --no-verify-jwt
   supabase secrets set RAPIDAPI_KEY=<your X-RapidAPI-Key>
   ```

Data is cached on the device and works offline. Changes sync when you're back online.

## Data

- Airports come from [OurAirports](https://ourairports.com/data/) (public domain). To regenerate them, run `node scripts/build-airports.mjs airports.csv src/data/airports.json`.
- Country shapes come from `world-atlas` (Natural Earth).
