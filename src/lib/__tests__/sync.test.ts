// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Flight } from '../types';

/** Minimal in-memory stand-in for the Supabase tables, PIN functions and row-level security that sync.ts uses. */
type Row = { id: string; username?: string; data: unknown; updated_at: string; deleted: boolean };
const server: Record<string, Map<string, Row>> = { flights: new Map(), trips: new Map(), countries: new Map() };
/** Primary keys: flights/trips have globally unique ids, countries are unique per user. */
const key = (table: string, r: { id: string; username?: string }) => (table === 'countries' ? `${r.username}/${r.id}` : r.id);
let countriesTable = true; // false = migrate-add-countries.sql hasn't been run

const users = new Map<string, string | null>(); // username → PIN (null = legacy account, first sign-in sets it)
const sessions = new Map<string, string>(); // token → username
let nextToken = 0;
const newSession = (u: string) => { const t = `tok${++nextToken}`; sessions.set(t, u); return { username: u, token: t }; };

vi.mock('../../config', () => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', cloudConfigured: () => true }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, _key: string, opts?: { global?: { headers?: Record<string, string> } }) => {
    const token = opts?.global?.headers?.['x-session'];
    const me = () => (token ? sessions.get(token) ?? null : null);
    return {
      rpc: async (fn: string, args: Record<string, string> = {}) => {
        const u = (args.p_username ?? '').trim().toLowerCase();
        if (fn === 'app_user') return { data: me(), error: null };
        if (fn === 'sign_out') { sessions.delete(args.p_token); return { data: null, error: null }; }
        if (fn === 'create_account') {
          if (users.has(u)) return { data: { error: 'That username is taken.' }, error: null };
          users.set(u, args.p_pin);
          return { data: newSession(u), error: null };
        }
        if (fn === 'sign_in') {
          if (!users.has(u)) return { data: { error: 'Wrong username or PIN.' }, error: null };
          if (users.get(u) === null) users.set(u, args.p_pin);
          if (users.get(u) !== args.p_pin) return { data: { error: 'Wrong username or PIN.' }, error: null };
          return { data: newSession(u), error: null };
        }
        throw new Error(`unknown rpc ${fn}`);
      },
      from: (table: string) => ({
        select: () => ({
          eq: (_col: string, val: string) => ({
            order: () => ({
              range: async (from: number, to: number) => table === 'countries' && !countriesTable ? { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } } : ({
                data: [...server[table].values()].filter((r) => r.username === val && r.username === me()).sort((a, b) => a.id.localeCompare(b.id)).slice(from, to + 1),
                error: null,
              }),
            }),
          }),
        }),
        upsert: async (rows: Row[]) => {
          if (rows.some((r) => r.username !== me() || (server[table].has(key(table, r)) && server[table].get(key(table, r))!.username !== me()))) {
            return { error: { message: 'new row violates row-level security policy' } };
          }
          // Postgres returns timestamptz as "+00:00", not "Z" — mimic that.
          for (const r of rows) server[table].set(key(table, r), { ...r, updated_at: new Date(r.updated_at).toISOString().replace('Z', '+00:00') });
          return { error: null };
        },
      }),
    };
  },
}));

const flight = (id: string, updatedAt: string): Flight => ({
  id, tripId: null, date: '2026-01-10', flightNumber: 'AC856', airline: 'Air Canada', from: 'YYZ', to: 'LHR',
  outcome: 'cleared', distanceKm: 5700, updatedAt,
});

/** Pending auto-push timers. Every "device" shares one localStorage here, so a closed device's late push would overwrite the next one's data. */
const timers = new Set<ReturnType<typeof setTimeout>>();
const realSetTimeout = globalThis.setTimeout;
vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
  const t = realSetTimeout(fn, ms);
  timers.add(t);
  return t;
}) as unknown as typeof window.setTimeout);
const closeDevice = () => { timers.forEach((t) => clearTimeout(t)); timers.clear(); };

/** Each "device" gets its own localStorage and a fresh copy of the store + sync modules. */
async function device(storage: Record<string, string>) {
  closeDevice();
  localStorage.clear();
  for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
  vi.resetModules();
  const store = await import('../store');
  const sync = await import('../sync');
  if (!store.getState().settings.username) store.setState((st) => ({ ...st, session: newSession('me').token, settings: { ...st.settings, username: 'me' } }));
  const save = () => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; storage[k] = localStorage.getItem(k)!; } };
  return { store, sync, save };
}

beforeEach(() => {
  server.flights.clear(); server.trips.clear(); server.countries.clear(); countriesTable = true; sessions.clear();
  users.clear(); users.set('me', '1111'); users.set('alex', '2222');
});

describe('sync', () => {
  it('downloads flights another device uploaded late with an older timestamp', async () => {
    const computer: Record<string, string> = {};
    const phone: Record<string, string> = {};

    // 1. Computer signs in first and syncs while empty (this used to set lastPull = now).
    let d = await device(computer);
    await d.sync.syncNow();
    d.save();
    expect(d.store.getState().lastPull).toBeTruthy();

    // 2. Phone has a flight edited a week ago, then syncs (uploads it).
    d = await device(phone);
    d.store.saveFlight(flight('f1', ''));
    d.store.setState((s) => ({ ...s, flights: { f1: { ...s.flights.f1, updatedAt: '2026-11-05T10:00:00.000Z' } } }));
    await d.sync.syncNow();
    d.save();
    expect(server.flights.has('f1')).toBe(true);

    // 3. Computer syncs again and must now have the flight.
    d = await device(computer);
    await d.sync.syncNow();
    expect(d.store.liveFlights().map((f) => f.id)).toEqual(['f1']);
    expect(d.store.getState().sync.status).toBe('idle');
  });

  it('uploads local flights the server never received, even if not marked dirty', async () => {
    const phone: Record<string, string> = {};
    const d = await device(phone);
    d.store.setState((s) => ({ ...s, flights: { f2: flight('f2', '2026-11-01T00:00:00.000Z') }, dirty: { flights: [], trips: [], countries: [] } }));
    await d.sync.syncNow();
    expect(server.flights.has('f2')).toBe(true);
  });

  it('keeps the newest edit when both sides changed, and propagates deletes', async () => {
    server.flights.set('f3', { id: 'f3', username: 'me', data: { ...flight('f3', ''), seat: 'old' }, updated_at: '2026-11-01T00:00:00+00:00', deleted: false });
    const phone: Record<string, string> = {};
    let d = await device(phone);
    d.store.setState((s) => ({ ...s, flights: { f3: { ...flight('f3', '2026-11-02T00:00:00.000Z'), seat: 'new' } } }));
    await d.sync.syncNow();
    expect((server.flights.get('f3')!.data as Flight).seat).toBe('new');

    // Delete on the phone, then a second device should see it gone.
    d.store.deleteFlight('f3');
    await d.sync.syncNow();
    d.save();
    expect(server.flights.get('f3')!.deleted).toBe(true);

    d = await device({});
    await d.sync.syncNow();
    expect(d.store.liveFlights()).toEqual([]);
  });

  it('does not re-upload unchanged rows on every sync', async () => {
    const phone: Record<string, string> = {};
    const d = await device(phone);
    d.store.saveFlight(flight('f4', ''));
    await d.sync.syncNow();
    const first = server.flights.get('f4')!.updated_at;
    await d.sync.syncNow();
    expect(server.flights.get('f4')!.updated_at).toBe(first);
    expect(d.store.getState().dirty.flights).toEqual([]);
  });

  it('signs in with username + PIN, and rejects a wrong PIN or unknown user', async () => {
    const d = await device({});
    await d.sync.signOut();
    await expect(d.sync.signIn('nobody', '1111')).rejects.toThrow(/Wrong username or PIN/);
    await expect(d.sync.signIn('me', '9999')).rejects.toThrow(/Wrong username or PIN/);
    await expect(d.sync.signIn('me', '12')).rejects.toThrow(/4 digits/);
    expect(d.store.getState().session).toBeNull();
    await d.sync.signIn('  Me ', '1111');
    expect(d.store.getState().settings.username).toBe('me');
    expect(d.store.getState().sync.user).toBe('me');
  });

  it('creates an account, refuses a taken username, and stays signed in across launches', async () => {
    const phone: Record<string, string> = {};
    let d = await device(phone);
    await d.sync.signOut();
    await expect(d.sync.createAccount('alex', '1234')).rejects.toThrow(/taken/);
    await d.sync.createAccount('Sam', '4321');
    d.store.saveFlight(flight('s1', ''));
    await d.sync.syncNow();
    d.save();
    expect(server.flights.get('s1')?.username).toBe('sam');

    // Reopening the app reuses the stored session: no PIN needed.
    d = await device(phone);
    await d.sync.initSync();
    expect(d.store.getState().sync.status).toBe('idle');
    expect(d.store.getState().sync.user).toBe('sam');
  });

  it('asks for the PIN again when the server no longer knows the session', async () => {
    const phone: Record<string, string> = {};
    let d = await device(phone);
    d.save();
    sessions.clear(); // e.g. a device from before PINs, or signed out elsewhere
    d = await device(phone);
    await d.sync.syncNow();
    expect(d.store.getState().sync.status).toBe('signed-out');
    expect(d.store.getState().session).toBeNull();
    expect(d.store.getState().settings.username).toBe('me'); // prefilled for sign-in
    await d.sync.signIn('me', '1111');
    expect(d.store.getState().sync.status).toBe('idle');
  });

  it('lets a legacy account without a PIN choose one on first sign-in', async () => {
    users.set('cai', null);
    const d = await device({});
    await d.sync.signOut();
    await d.sync.signIn('cai', '5555');
    await d.sync.signOut();
    await expect(d.sync.signIn('cai', '0000')).rejects.toThrow(/Wrong/);
    await d.sync.signIn('cai', '5555');
    expect(d.store.getState().sync.user).toBe('cai');
  });

  it('keeps pre-account local data and uploads it on first sign-in', async () => {
    const d = await device({});
    await d.sync.signOut();
    d.store.setState((s) => ({ ...s, owner: null, flights: { f5: flight('f5', '2026-11-01T00:00:00.000Z') } }));
    await d.sync.signIn('me', '1111');
    expect(server.flights.get('f5')?.username).toBe('me');
  });

  it('keeps each user’s flights separate when switching accounts on one device', async () => {
    const d = await device({});
    await d.sync.signIn('me', '1111');
    d.store.saveFlight(flight('mine', ''));
    await d.sync.signOut();
    await d.sync.signIn('alex', '2222');
    expect(d.store.liveFlights()).toEqual([]);
    d.store.saveFlight(flight('theirs', ''));
    await d.sync.syncNow();
    expect(server.flights.get('mine')?.username).toBe('me');
    expect(server.flights.get('theirs')?.username).toBe('alex');

    await d.sync.signOut();
    await d.sync.signIn('me', '1111');
    expect(d.store.liveFlights().map((f) => f.id)).toEqual(['mine']);
  });

  it('syncs marked and unmarked countries between devices, separately from flights', async () => {
    const phone: Record<string, string> = {};
    let d = await device(phone);
    d.store.saveFlight(flight('f6', ''));
    d.store.setVisited('JP', true);
    d.store.setVisited('PE', true);
    d.store.setVisited('PE', false);
    await d.sync.syncNow();
    d.save();
    expect(d.store.visitedCountries()).toEqual(['JP']); // the flight's CA and GB are not added
    expect(d.store.getState().dirty.countries).toEqual([]);

    d = await device({});
    await d.sync.syncNow();
    expect(d.store.visitedCountries()).toEqual(['JP']);
  });

  it('marks the country along with a state or province, but not the reverse', async () => {
    const d = await device({});
    d.store.setVisited('US-CA', true);
    expect(d.store.visitedCountries().sort()).toEqual(['US', 'US-CA']);
    d.store.setVisited('US-CA', false);
    d.store.setVisited('CA', true);
    expect(d.store.visitedCountries().sort()).toEqual(['CA', 'US']);
  });

  it('stores the year of a visit, syncs changes to it, and gives it to a newly marked country', async () => {
    const phone: Record<string, string> = {};
    let d = await device(phone);
    d.store.setVisited('JP', true, 2019);
    d.store.setVisited('US', true); // marked before years existed
    d.store.setVisited('US-CA', true, 2015);
    d.store.setVisited('CA-ON', true, 2001);
    await d.sync.syncNow();
    d.save();

    d = await device({});
    await d.sync.syncNow();
    const years = () => Object.fromEntries(Object.values(d.store.getState().countries).map((c) => [c.id, c.year]));
    expect(years()).toEqual({ JP: 2019, US: null, 'US-CA': 2015, CA: 2001, 'CA-ON': 2001 });
    await new Promise((r) => realSetTimeout(r, 5)); // a later edit
    d.store.setVisited('JP', true, 2020);
    await d.sync.syncNow();

    d = await device(phone);
    await d.sync.syncNow();
    expect(years().JP).toBe(2020);
    d.store.setVisited('JP', false);
    expect(years().JP).toBeNull();
  });

  it('moves a Palestine mark, local or synced, onto Israel without overriding an existing one', async () => {
    const row = (id: string, year: number) => server.countries.set(`me/${id}`, { id, username: 'me', data: { id, year }, updated_at: '2026-12-01T00:00:00+00:00', deleted: false });
    row('PS', 2010);
    const d = await device({});
    await d.sync.syncNow();
    expect(d.store.visitedCountries()).toEqual(['IL']);
    expect(d.store.getState().countries.IL.year).toBe(2010);
    expect(server.countries.get('me/PS')?.deleted).toBe(true);
    expect(server.countries.get('me/IL')?.deleted).toBe(false);
    d.store.setVisited('IL', false);
    await d.sync.syncNow();
    expect(d.store.visitedCountries()).toEqual([]); // and it stays removed

    expect(d.store.foldCountries({ PS: { id: 'PS', year: 2010, updatedAt: '' }, IL: { id: 'IL', year: 2020, updatedAt: '' } }).IL.year).toBe(2020);
  });

  it('lets two accounts mark the same country', async () => {
    const d = await device({});
    await d.sync.signIn('me', '1111');
    d.store.setVisited('JP', true);
    await d.sync.signOut();
    await d.sync.signIn('alex', '2222');
    expect(d.store.visitedCountries()).toEqual([]);
    d.store.setVisited('JP', true);
    await d.sync.syncNow();
    expect(d.store.getState().sync.status).toBe('idle');
    expect([...server.countries.keys()].sort()).toEqual(['alex/JP', 'me/JP']);
  });

  it('still syncs flights when the countries table is missing, then uploads countries once it exists', async () => {
    countriesTable = false;
    const d = await device({});
    d.store.saveFlight(flight('f7', ''));
    d.store.setVisited('JP', true);
    await d.sync.syncNow();
    expect(server.flights.has('f7')).toBe(true);
    expect(d.store.getState().sync).toMatchObject({ status: 'idle', countriesUnavailable: true });
    expect(d.store.visitedCountries()).toEqual(['JP']);

    countriesTable = true;
    await d.sync.syncNow();
    expect(server.countries.has('me/JP')).toBe(true);
    expect(d.store.getState().sync.countriesUnavailable).toBe(false);
  });

  it('loads data saved before the Countries tab, and round-trips countries through a backup', async () => {
    const old = { flights: {}, trips: {}, dirty: { flights: [], trips: [] }, settings: { units: 'km', homeAirport: 'YYZ', username: '' } };
    let d = await device({ 'passport.v1': JSON.stringify(old) });
    d.store.setVisited('JP', true);
    const backup = d.store.exportJSON();
    d = await device({});
    expect(d.store.importJSON(backup)).toEqual({ flights: 0, countries: 1 });
    expect(d.store.visitedCountries()).toEqual(['JP']);
  });
});
