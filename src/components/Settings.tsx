import { useRef, useState } from 'react';
import Sheet from './Sheet';
import { exportJSON, importJSON, liveFlights, liveTrips, updateSettings, useStore, visitedCountries } from '../lib/store';
import { createAccount, signIn, signOut, syncNow } from '../lib/sync';
import { airport } from '../lib/airports';
import { todayISO } from '../lib/format';
import { countCountries } from '../lib/world';
import './passport.css';

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 4);

function SyncPanel() {
  const sync = useStore((s) => s.sync);
  const lastUser = useStore((s) => s.settings.username);
  const [mode, setMode] = useState<'in' | 'new'>('in');
  const [username, setUsername] = useState(lastUser);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const creating = mode === 'new';
  const ready = !!username.trim() && pin.length === 4 && (!creating || pin2.length === 4);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (creating && pin !== pin2) { setMsg('The PINs don’t match.'); return; }
    setBusy(true); setMsg(null);
    try {
      await (creating ? createAccount : signIn)(username, pin);
      setPin(''); setPin2('');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err));
      setPin(''); setPin2('');
    } finally { setBusy(false); }
  }

  // A masked text field, not type="password": iOS would otherwise offer a "Strong Password" that a PIN can't use.
  const pinInput = (value: string, set: (v: string) => void, label: string) => (
    <div className="field"><label>{label}</label>
      <input className="input pin" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="off"
        autoCorrect="off" spellCheck={false} enterKeyHint="go" value={value} onChange={(e) => set(digits(e.target.value))} />
    </div>
  );

  const dot = sync.status === 'idle' ? 'ok' : sync.status === 'syncing' ? 'busy' : sync.status === 'error' ? 'err' : '';
  const statusText = {
    off: 'Cloud sync isn’t set up in this build. Your data is stored on this device only.',
    'signed-out': sync.message ?? 'Sign in or create an account to back up and sync your flights.',
    idle: `Synced${sync.lastSync ? ` · ${new Date(sync.lastSync).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`,
    syncing: 'Syncing…',
    error: `Sync error: ${sync.message ?? 'unknown'}`,
  }[sync.status];
  const signedIn = !!sync.user;

  return (
    <div className="stack">
      <div className="set-status"><span className={`set-dot ${dot}`} /><span className={sync.status === 'error' ? '' : 'muted'} style={sync.status === 'error' ? { color: 'var(--bad)' } : undefined}>{statusText}</span></div>

      {sync.status === 'signed-out' && (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <div className="seg">
            <button type="button" aria-pressed={!creating} onClick={() => { setMode('in'); setMsg(null); }}>Sign in</button>
            <button type="button" aria-pressed={creating} onClick={() => { setMode('new'); setMsg(null); }}>Create account</button>
          </div>
          <div className="field"><label>Username</label>
            <input className="input" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              enterKeyHint="next" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          {pinInput(pin, setPin, creating ? 'Choose a 4-digit PIN' : 'PIN')}
          {creating && pinInput(pin2, setPin2, 'Confirm PIN')}
          <button className="btn btn-primary" type="submit" disabled={busy || !ready}>
            {busy ? (creating ? 'Creating…' : 'Signing in…') : creating ? 'Create account' : 'Sign in'}
          </button>
          {creating && <div className="faint" style={{ fontSize: 12, paddingLeft: 4 }}>You’ll stay signed in on this device. The PIN is only asked for when you sign in again.</div>}
        </form>
      )}

      {signedIn && (
        <>
          <div className="muted" style={{ fontSize: 14, paddingLeft: 4 }}>Signed in as <strong style={{ color: 'var(--text)' }}>{sync.user}</strong></div>
          <div className="hstack">
            <button className="btn" style={{ flex: 1 }} disabled={sync.status === 'syncing'} onClick={() => void syncNow()}>Sync now</button>
            <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => void signOut()}>Sign out</button>
          </div>
        </>
      )}
      {msg && <div className="set-msg err">{msg}</div>}
    </div>
  );
}

export default function Settings({ depth }: { depth: number }) {
  const settings = useStore((s) => s.settings);
  const flightCount = useStore((s) => liveFlights(s).length);
  const tripCount = useStore((s) => liveTrips(s).length);
  const countryCount = useStore((s) => countCountries(visitedCountries(s)));
  const [home, setHome] = useState(settings.homeAirport);
  const fileRef = useRef<HTMLInputElement>(null);
  const homeAirport = airport(home);

  async function doExport() {
    const name = `passport-backup-${todayISO()}.json`;
    const json = exportJSON();
    const file = new File([json], name, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: name }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function doImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const n = importJSON(await f.text());
      alert(`Imported ${n.flights} flight${n.flights === 1 ? '' : 's'}${n.countries ? ` and ${n.countries} visited ${n.countries === 1 ? 'place' : 'places'}` : ''}.`);
    } catch (err) {
      alert(`Couldn’t import that file: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <Sheet depth={depth} title="Settings">
      <div className="section-title" style={{ marginTop: 8 }}>Units</div>
      <div className="seg">
        {(['km', 'mi'] as const).map((u) => (
          <button key={u} aria-pressed={settings.units === u} onClick={() => updateSettings({ units: u })}>{u === 'km' ? 'Kilometres' : 'Miles'}</button>
        ))}
      </div>

      <div className="section-title">Home airport</div>
      <div className="field">
        <input className="input code" maxLength={3} value={home} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          onChange={(e) => {
            const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '');
            setHome(v);
            if (airport(v)) updateSettings({ homeAirport: v });
          }} />
        <label style={{ color: homeAirport ? 'var(--text-2)' : home.length === 3 ? 'var(--bad)' : 'var(--text-3)' }}>
          {homeAirport ? `${homeAirport.name} · ${homeAirport.city}` : home.length === 3 ? 'Unknown airport code' : 'Enter a 3-letter IATA code'}
        </label>
      </div>

      <div className="section-title">Cloud sync</div>
      <SyncPanel />

      <div className="section-title">Data</div>
      <div className="list">
        <div className="row"><span className="grow">Flights</span><span className="num muted">{flightCount}</span></div>
        <div className="row"><span className="grow">Trips</span><span className="num muted">{tripCount}</span></div>
        <div className="row"><span className="grow">Countries marked</span><span className="num muted">{countryCount}</span></div>
        <button className="row" onClick={() => void doExport()}><span className="grow link" style={{ fontSize: 16 }}>Export backup (JSON)</span></button>
        <button className="row" onClick={() => fileRef.current?.click()}><span className="grow link" style={{ fontSize: 16 }}>Import backup</span></button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void doImport(e)} />

      <p className="faint" style={{ textAlign: 'center', fontSize: 12, marginTop: 28 }}>Standby Passport · data stays on your device and syncs to your account.</p>
    </Sheet>
  );
}
