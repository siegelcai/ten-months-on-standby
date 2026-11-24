import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getState, onLocalChange, setState, setSync } from './store';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, cloudConfigured } from '../config';
import type { Flight, Trip } from './types';

let client: SupabaseClient | null = null;
let pushTimer: number | undefined;
let running = false;

export const normalizeUsername = (u: string) => u.trim().toLowerCase();

export function supabase(): SupabaseClient | null {
  if (!cloudConfigured()) return null;
  client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

const currentUser = () => getState().settings.username || null;

export async function initSync() {
  try { localStorage.removeItem('passport.auth'); } catch { /* old email-login session, no longer used */ }
  if (!supabase()) { setSync({ status: 'off', user: null }); return; }
  const user = currentUser();
  setSync({ status: user ? 'idle' : 'signed-out', user });
  if (user) await syncNow();
}

onLocalChange(() => {
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void syncNow(), 1500);
});
window.addEventListener('online', () => void syncNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });

type Row = { id: string; data: Flight | Trip; updated_at: string; deleted: boolean };

export async function syncNow() {
  const sb = supabase();
  if (!sb || running || !navigator.onLine) return;
  const user = currentUser();
  if (!user) return;
  running = true;
  setSync({ status: 'syncing', message: null, user });
  try {
    // Full two-way reconcile on every sync. (An incremental "changed since last pull" filter is
    // unsafe here: updated_at is the editing device's clock, so rows uploaded late by another
    // device can carry timestamps older than our last pull and would never be downloaded.)
    for (const table of ['flights', 'trips'] as const) {
      // 1. Download everything this user has on the server.
      const remote = new Map<string, Row>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from(table).select('id,data,updated_at,deleted').eq('username', user).order('id').range(from, from + 999);
        if (error) throw error;
        for (const r of (data ?? []) as Row[]) remote.set(r.id, r);
        if (!data || data.length < 1000) break;
      }

      // 2. Merge: whichever side was edited most recently wins.
      setState((st) => {
        const next = { ...st[table] } as Record<string, Flight | Trip>;
        for (const r of remote.values()) {
          const local = next[r.id];
          const remoteTime = Date.parse(r.updated_at);
          if (!local || Date.parse(local.updatedAt) < remoteTime) next[r.id] = { ...r.data, updatedAt: r.updated_at, deleted: r.deleted };
        }
        return { ...st, [table]: next };
      });

      // 3. Upload anything the server is missing or has an older copy of.
      const s = getState();
      const local = Object.values(s[table]) as (Flight | Trip)[];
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
    setSync({ status: 'idle', lastSync: new Date().toISOString() });
  } catch (e) {
    setSync({ status: 'error', message: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) });
  } finally {
    running = false;
  }
}

/** Username-only sign-in. The user must already exist in the `users` table (add new people there). */
export async function signIn(username: string) {
  const sb = supabase();
  if (!sb) throw new Error('Cloud sync is not configured in this build.');
  const user = normalizeUsername(username);
  const { data, error } = await sb.from('users').select('username').eq('username', user).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`No user named “${user}”.`);
  // Local data from a different account must not be uploaded into this one.
  // (owner === null means it predates accounts on this device, so it is kept and uploaded.)
  setState((s) => {
    const switching = s.owner !== null && s.owner !== user;
    return {
      ...s,
      ...(switching ? { flights: {}, trips: {}, dirty: { flights: [], trips: [] } } : {}),
      owner: user,
      lastPull: null,
      settings: { ...s.settings, username: user },
    };
  });
  setSync({ status: 'idle', user, message: null });
  await syncNow();
}

export async function signOut() {
  await syncNow(); // push any last edits before letting go of the account
  setState((s) => ({ ...s, lastPull: null, settings: { ...s.settings, username: '' } }));
  setSync({ status: supabase() ? 'signed-out' : 'off', user: null, message: null });
}
