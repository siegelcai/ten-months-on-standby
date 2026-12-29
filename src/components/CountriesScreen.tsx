import { useMemo, useState } from 'react';
import type { MapView } from '../lib/mapShapes';
import { openModal } from '../lib/nav';
import { useStore, visitedCountries } from '../lib/store';
import { PLACE_SETS } from '../lib/world';
import { ListIcon } from './icons';
import PlaceMap from './PlaceMap';
import './countries.css';
import './passport.css';

const VIEWS: MapView[] = ['countries', 'states', 'provinces'];

/** Lifetime map of countries, US states and Canadian provinces (each with its own count), marked by hand. Independent of the flight log. */
export default function CountriesScreen() {
  const visited = useStore((s) => visitedCountries(s));
  const localOnly = useStore((s) => !!s.sync.user && !!s.sync.countriesUnavailable);
  const [view, setView] = useState<MapView>('countries');
  const set = useMemo(() => new Set(visited), [visited]);

  const { noun, places, extra } = PLACE_SETS[view];
  const total = places.filter((p) => !p.territory).length;
  const been = places.filter((p) => set.has(p.code));
  const count = been.filter((p) => !p.territory).length;
  const extras = been.length - count;

  return (
    <div className="cm-screen">
      <PlaceMap key={view} view={view} visited={set} />
      <header className="cm-top">
        <div className="seg">
          {VIEWS.map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{PLACE_SETS[v].label}</button>)}
        </div>
        <div className="cl-count">
          <span><span className="big-num">{count}</span> <span className="muted">of {total} {noun}</span></span>
          <span className="muted num">{((count / total) * 100).toFixed(1)}%</span>
        </div>
        <div className="muted cl-note">
          {!been.length ? 'Tap the map to mark everywhere you’ve ever been.' : extras > 0 ? `Plus ${extras} ${extra[extras === 1 ? 0 : 1]}` : ''}
        </div>
        {localOnly && <div className="set-msg">Saved on this device only. Cloud sync for countries needs a one-time database update (see the README).</div>}
      </header>
      <button className="btn cm-list" onClick={() => openModal({ type: 'places', view })}><ListIcon />Search or see list</button>
    </div>
  );
}
