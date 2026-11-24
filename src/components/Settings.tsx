import { useRef, useState } from 'react';
import Sheet from './Sheet';
import { exportJSON, importJSON, liveFlights, liveTrips, updateSettings, useStore } from '../lib/store';
import { signIn, signOut, syncNow } from '../lib/sync';
import { airport } from '../lib/airports';
import { todayISO } from '../lib/format';
import './passport.css';

function SyncPanel() {
  const sync = useStore((s) => s.sync);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { await signIn(username); setUsername(''); }
    catch (err) { setMsg(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err)); }
    finally { setBusy(false); }
  }

  const dot = sync.status === 'idle' ? 'ok' : sync.status === 'syncing' ? 'busy' : sync.status === 'error' ? 'err' : '';
  const statusText = {
    off: 'Cloud sync isn’t set up in this build. Your data is stored on this device only.',
    'signed-out': 'Sign in with your username to sync across devices.',
    idle: `Synced${sync.lastSync ? ` · ${new Date(sync.lastSync).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`,
    syncing: 'Syncing…',
    error: `Sync error: ${sync.message ?? 'unknown'}`,
  }[sync.status];
  const signedIn = !!sync.user;

  return (
    <div className="stack">
      <div className="set-status"><span className={`set-dot ${dot}`} /><span className={sync.status === 'error' ? '' : 'muted'} style={sync.status === 'error' ? { color: 'var(--bad)' } : undefined}>{statusText}</span></div>

      {sync.status === 'signed-out' && (
        <form className="stack" onSubmit={(e) => void login(e)}>
          <div className="field"><label>Username</label>
            <input className="input" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              enterKeyHint="go" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy || !username.trim()}>{busy ? 'Signing in…' : 'Sign in'}</button>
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
      alert(`Imported ${n} flight${n === 1 ? '' : 's'}.`);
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
        <button className="row" onClick={() => void doExport()}><span className="grow link" style={{ fontSize: 16 }}>Export backup (JSON)</span></button>
        <button className="row" onClick={() => fileRef.current?.click()}><span className="grow link" style={{ fontSize: 16 }}>Import backup</span></button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void doImport(e)} />

      <p className="faint" style={{ textAlign: 'center', fontSize: 12, marginTop: 28 }}>Standby Passport · data stays on your device and syncs to your account.</p>
    </Sheet>
  );
}
