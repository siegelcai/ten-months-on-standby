import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { foldCountries, getState, onLocalChange, setState, setSync } from './store';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, cloudConfigured } from '../config';
import type { Flight, Trip, VisitedCountry } from './types';

let client: SupabaseClient | null = null;
let clientToken: string | null = null;
let pushTimer: number | undefined;
let running = false;

export const normalizeUsername = (u: string) => u.trim().toLowerCase();

/** Client for the current session: row-level security only shows rows owned by the x-session token's user. */
export function supabase(): SupabaseClient | null {
  if (!cloudConfigured()) return null;
  const token = getState().session;
  if (!client || clientToken !== token) {
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: token ? { 'x-session': token } : {} },
    });
    clientToken = token;
  }
  return client;
}

/** Signed in = a username plus a live session. (A username alone means the PIN is needed again.) */
const currentUser = () => (getState().session && getState().settings.username) || null;

export async function initSync() {
  try { localStorage.removeItem('passport.auth'); } catch { /* old email-login session, no longer used */ }
  if (!supabase()) { setSync({ status: 'off', user: null }); return; }
  const user = currentUser();
  setSync({ status: user ? 'idle' : 'signed-out', user });
  if (user) await syncNow();
}

/** The server no longer knows our session (signed out elsewhere, or from before PINs): ask for the PIN again. */
function sessionEnded() {
  setState((s) => ({ ...s, session: null }));
  setSync({ status: 'signed-out', user: null, message: 'Please sign in again with your PIN.' });
}

onLocalChange(() => {
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void syncNow(), 1500);
});
window.addEventListener('online', () => void syncNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });

type Item = Flight | Trip | VisitedCountry;
type Row = { id: string; data: Item; updated_at: string; deleted: boolean };

/** PostgREST / Postgres codes for a table that doesn't exist. */
const missingTable = (e: { code?: string }) => e.code === 'PGRST205' || e.code === '42P01';

export async function syncNow() {
  const sb = supabase();
  if (!sb || running || !navigator.onLine) return;
  const user = currentUser();
  if (!user) return;
  running = true;
  setSync({ status: 'syncing', message: null, user });
  try {
    const { data: who, error: whoErr } = await sb.rpc('app_user');
    if (whoErr) throw whoErr;
    if (who !== user) { sessionEnded(); return; }
    // Full two-way reconcile on every sync. (An incremental "changed since last pull" filter is
    // unsafe here: updated_at is the editing device's clock, so rows uploaded late by another
    // device can carry timestamps older than our last pull and would never be downloaded.)
    let countriesUnavailable = false;
    for (const table of ['flights', 'trips', 'countries'] as const) {
      // 1. Download everything this user has on the server.
      const remote = new Map<string, Row>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from(table).select('id,data,updated_at,deleted').eq('username', user).order('id').range(from, from + 999);
        if (error && table === 'countries' && missingTable(error)) { countriesUnavailable = true; break; }
        if (error) throw error;
        for (const r of (data ?? []) as Row[]) remote.set(r.id, r);
        if (!data || data.length < 1000) break;
      }

      if (table === 'countries' && countriesUnavailable) continue; // keep them on this device until the table exists

      // 2. Merge: whichever side was edited most recently wins.
      setState((st) => {
        const next = { ...st[table] } as Record<string, Item>;
        for (const r of remote.values()) {
          const local = next[r.id];
          const remoteTime = Date.parse(r.updated_at);
          if (!local || Date.parse(local.updatedAt) < remoteTime) next[r.id] = { ...r.data, updatedAt: r.updated_at, deleted: r.deleted };
        }
        return { ...st, [table]: table === 'countries' ? foldCountries(next as Record<string, VisitedCountry>) : next };
      });

      // 3. Upload anything the server is missing or has an older copy of.
      const s = getState();
      const local = Object.values(s[table]) as Item[];
      const toPush = local.filter((d) => {
        const r = remote.get(d.id);
        return !r || Date.parse(d.updatedAt) > Date.parse(r.updated_at) || !!d.deleted !== r.deleted;
      });
      for (let i = 0; i < toPush.length; i += 500) {
        const rows = toPush.slice(i, i + 500).map((d) => ({ id: d.id, username: user, data: d, updated_at: d.updatedAt, deleted: !!d.deleted }));
        const { error } = await sb.from(table).upsert(rows);
        if (error) throw error;
      }

      // Anything we just reconciled is no longer dirty (unless it was edited again meanwhile).
      const pushed = new Map(toPush.map((d) => [d.id, d.updatedAt]));
      setState((st) => ({
        ...st,
        dirty: { ...st.dirty, [table]: st.dirty[table].filter((id) => {
          const cur = st[table][id]?.updatedAt;
          const r = remote.get(id);
          return !(pushed.get(id) === cur || (r && cur && Date.parse(r.updated_at) >= Date.parse(cur)));
        }) },
      }));
    }
    setState((st) => ({ ...st, lastPull: new Date().toISOString() }));
    setSync({ status: 'idle', lastSync: new Date().toISOString(), countriesUnavailable });
  } catch (e) {
    setSync({ status: 'error', message: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) });
  } finally {
    running = false;
  }
}

type AuthResult = { username?: string; token?: string; error?: string };

async function authRpc(fn: 'sign_in' | 'create_account', username: string, pin: string) {
  const sb = supabase();
  if (!sb) throw new Error('Cloud sync is not configured in this build.');
  if (!/^\d{4}$/.test(pin)) throw new Error('PIN must be 4 digits.');
  const { data, error } = await sb.rpc(fn, { p_username: normalizeUsername(username), p_pin: pin });
  if (error) throw error;
  const res = (data ?? {}) as AuthResult;
  if (res.error || !res.username || !res.token) throw new Error(res.error ?? 'Sign-in failed.');
  await startSession(res.username, res.token);
}

async function startSession(user: string, token: string) {
  // Local data from a different account must not be uploaded into this one.
  // (owner === null means it predates accounts on this device, so it is kept and uploaded.)
  setState((s) => {
    const switching = s.owner !== null && s.owner !== user;
    return {
      ...s,
      ...(switching ? { flights: {}, trips: {}, countries: {}, dirty: { flights: [], trips: [], countries: [] } } : {}),
      owner: user,
      session: token,
      lastPull: null,
      settings: { ...s.settings, username: user },
    };
  });
  setSync({ status: 'idle', user, message: null });
  await syncNow();
}

/** Sign in with username + 4-digit PIN. The session is remembered, so the PIN is only asked for here. */
export const signIn = (username: string, pin: string) => authRpc('sign_in', username, pin);

/** Create a new account with a 4-digit PIN and sign in to it. */
export const createAccount = (username: string, pin: string) => authRpc('create_account', username, pin);

export async function signOut() {
  await syncNow(); // push any last edits before letting go of the account
  const token = getState().session;
  if (token) { try { await supabase()?.rpc('sign_out', { p_token: token }); } catch { /* offline: the token just stays unused */ } }
  setState((s) => ({ ...s, session: null, lastPull: null, settings: { ...s.settings, username: '' } }));
  setSync({ status: supabase() ? 'signed-out' : 'off', user: null, message: null });
}
