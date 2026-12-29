import { useSyncExternalStore } from 'react';
import type { Flight, Trip, VisitedCountry } from './types';
import type { Units } from './format';
import { appCountry } from './countryCodes';
import { isPlace } from './world';

export interface Settings {
  units: Units;
  homeAirport: string;
  /** Cloud sync account (lowercase). Empty = signed out. Kept while the session has expired, to prefill sign-in. */
  username: string;
}

export interface SyncState {
  status: 'off' | 'signed-out' | 'idle' | 'syncing' | 'error';
  user?: string | null;
  message?: string | null;
  lastSync?: string | null;
  /** The server has no countries table yet (migrate-add-countries.sql not run), so countries stay on this device. */
  countriesUnavailable?: boolean;
}

interface State {
  flights: Record<string, Flight>;
  trips: Record<string, Trip>;
  /** Countries ever visited, marked by hand and keyed by ISO code (states and provinces too, e.g. US-CA). Separate from countries flown to. */
  countries: Record<string, VisitedCountry>;
  dirty: { flights: string[]; trips: string[]; countries: string[] };
  lastPull: string | null;
  /** Account the local flights/trips belong to (null = never signed in; data predates accounts). */
  owner: string | null;
  /** Server session token from sign_in/create_account; sent as the x-session header. null = needs the PIN. */
  session: string | null;
  settings: Settings;
  sync: SyncState;
}

const KEY = 'passport.v1';
const defaults: State = {
  flights: {},
  trips: {},
  countries: {},
  dirty: { flights: [], trips: [], countries: [] },
  lastPull: null,
  owner: null,
  session: null,
  settings: { units: 'km', homeAirport: 'YYZ', username: '' },
  sync: { status: 'off' },
};

/** Move marks saved under a code the app now treats as part of another country onto that country. */
export function foldCountries(countries: Record<string, VisitedCountry>): Record<string, VisitedCountry> {
  let out = countries;
  for (const c of Object.values(countries)) {
    const id = appCountry(c.id);
    if (id === c.id || c.deleted) continue;
    const at = new Date().toISOString();
    const target = out[id];
    out = { ...out, [c.id]: { ...c, deleted: true, updatedAt: at } };
    if (!target || target.deleted) out[id] = { id, year: c.year ?? null, updatedAt: at };
  }
  return out;
}

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) {
      // Drop per-device keys from before config was shared.
      const { units, homeAirport, username } = { ...defaults.settings, ...s.settings } as Settings;
      return { ...defaults, ...s, countries: foldCountries(s.countries ?? {}), dirty: { ...defaults.dirty, ...s.dirty }, settings: { units, homeAirport, username }, sync: { status: 'off' } };
    }
  } catch { /* ignore corrupted storage */ }
  return defaults;
}

let state: State = load();
const listeners = new Set<() => void>();
const changeHooks = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, sync: undefined }));
  } catch { /* storage full or unavailable */ }
}

export function setState(fn: (s: State) => State, opts: { local?: boolean } = {}) {
  state = fn(state);
  persist();
  listeners.forEach((l) => l());
  if (opts.local) changeHooks.forEach((h) => h());
}

export const getState = () => state;
export const onLocalChange = (fn: () => void) => { changeHooks.add(fn); return () => changeHooks.delete(fn); };

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

const now = () => new Date().toISOString();
const addDirty = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

export function saveFlight(f: Flight) {
  const flight = { ...f, updatedAt: now() };
  setState((s) => ({ ...s, flights: { ...s.flights, [f.id]: flight }, dirty: { ...s.dirty, flights: addDirty(s.dirty.flights, f.id) } }), { local: true });
}

export function deleteFlight(id: string) {
  const f = state.flights[id];
  if (f) saveFlight({ ...f, deleted: true });
}

export function saveTrip(t: Trip) {
  const trip = { ...t, updatedAt: now() };
  setState((s) => ({ ...s, trips: { ...s.trips, [t.id]: trip }, dirty: { ...s.dirty, trips: addDirty(s.dirty.trips, t.id) } }), { local: true });
}

export function deleteTrip(id: string) {
  const t = state.trips[id];
  if (!t) return;
  for (const f of Object.values(state.flights)) if (f.tripId === id && !f.deleted) saveFlight({ ...f, tripId: null });
  saveTrip({ ...t, deleted: true });
}

function saveCountry(c: VisitedCountry) {
  const country = { ...c, updatedAt: now() };
  setState((s) => ({ ...s, countries: { ...s.countries, [c.id]: country }, dirty: { ...s.dirty, countries: addDirty(s.dirty.countries, c.id) } }), { local: true });
}

/** Marking a state or province also marks its country, with the same year, if it isn't marked yet. Unmarking never touches the country. */
export function setVisited(code: string, visited: boolean, year: number | null = null) {
  saveCountry({ id: code, updatedAt: '', deleted: !visited, year: visited ? year : null });
  const country = code.split('-')[0];
  if (visited && country !== code && !visitedCountries().includes(country)) saveCountry({ id: country, updatedAt: '', year });
}

export function updateSettings(p: Partial<Settings>) {
  setState((s) => ({ ...s, settings: { ...s.settings, ...p } }));
}

export function setSync(p: Partial<SyncState>) {
  setState((s) => ({ ...s, sync: { ...s.sync, ...p } }));
}

const sortKey = (f: Flight) => f.date + (f.depSched ?? '');
/** Every non-deleted flight, flown and planned. Memoized on the flights object identity. */
let allSrc: Record<string, Flight> | null = null;
let allOut: Flight[] = [];
let loggedOut: Flight[] = [];
let plannedOut: Flight[] = [];
function split(s: State) {
  if (s.flights !== allSrc) {
    allSrc = s.flights;
    allOut = Object.values(s.flights).filter((f) => !f.deleted).sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
    loggedOut = allOut.filter((f) => !f.planned);
    plannedOut = allOut.filter((f) => f.planned).reverse(); // soonest first
  }
}
/** Logged (flown or bumped) flights, newest first. Planned flights are not included. */
export function liveFlights(s: State = state): Flight[] { split(s); return loggedOut; }
/** Planned flights, soonest first. */
export function plannedFlights(s: State = state): Flight[] { split(s); return plannedOut; }
/** Logged and planned flights together, newest first (for trips). */
export function allFlights(s: State = state): Flight[] { split(s); return allOut; }

/** A planned flight that a newly logged flight most likely corresponds to (same day + route, or same day + flight number). */
export function matchPlanned(f: Pick<Flight, 'date' | 'from' | 'to' | 'flightNumber'>, s: State = state): Flight | undefined {
  return plannedFlights(s).find((p) => p.date === f.date && ((p.from === f.from && p.to === f.to) || (!!f.flightNumber && p.flightNumber === f.flightNumber)));
}

let tripSrc: Record<string, Trip> | null = null;
let tripOut: Trip[] = [];
export function liveTrips(s: State = state): Trip[] {
  if (s.trips !== tripSrc) { tripSrc = s.trips; tripOut = Object.values(s.trips).filter((t) => !t.deleted); }
  return tripOut;
}

let countrySrc: Record<string, VisitedCountry> | null = null;
let countryOut: string[] = [];
/** ISO codes of every country, state and province marked as visited. */
export function visitedCountries(s: State = state): string[] {
  if (s.countries !== countrySrc) { countrySrc = s.countries; countryOut = Object.values(s.countries).filter((c) => !c.deleted).map((c) => c.id); }
  return countryOut;
}

export function exportJSON(): string {
  return JSON.stringify({ version: 1, exportedAt: now(), flights: Object.values(state.flights), trips: Object.values(state.trips), countries: Object.values(state.countries) }, null, 2);
}

export function importJSON(text: string): { flights: number; countries: number } {
  const data = JSON.parse(text) as { flights?: Flight[]; trips?: Trip[]; countries?: VisitedCountry[] };
  let n = 0;
  for (const t of data.trips ?? []) if (t.id && t.name) saveTrip(t);
  for (const f of data.flights ?? []) if (f.id && f.from && f.to) { saveFlight(f); n++; }
  let c = 0;
  for (const v of data.countries ?? []) if (isPlace(appCountry(v.id))) { saveCountry(v); if (!v.deleted) c++; }
  setState((s) => ({ ...s, countries: foldCountries(s.countries) }), { local: true });
  return { flights: n, countries: c };
}
