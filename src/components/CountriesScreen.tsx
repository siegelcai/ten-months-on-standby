import { useMemo, useState } from 'react';
import { flagEmoji } from '../lib/stats';
import { setVisited, useStore, visitedCountries } from '../lib/store';
import { COUNTRY_TOTAL, matchesPlace, PLACES, type Place } from '../lib/world';
import CountryMap from './CountryMap';
import { CheckIcon } from './icons';
import './countries.css';
import './passport.css';

type Filter = 'all' | 'been' | 'not';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'been', label: 'Been' }, { id: 'not', label: 'Not yet' }];
const continents = [...new Set(PLACES.map((p) => p.continent))];

/** Lifetime checklist of countries, marked by hand. Independent of the flight log. */
export default function CountriesScreen() {
  const visited = useStore((s) => visitedCountries(s));
  const localOnly = useStore((s) => !!s.sync.user && !!s.sync.countriesUnavailable);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const set = useMemo(() => new Set(visited), [visited]);

  const been = PLACES.filter((p) => set.has(p.code));
  const count = been.filter((p) => !p.territory).length;
  const territories = been.length - count;
  const shown = PLACES.filter((p) => (filter === 'all' || set.has(p.code) === (filter === 'been')) && matchesPlace(p, query));

  return (
    <div className="screen">
      <div className="screen-header"><h1 className="screen-title">Countries</h1></div>

      <div className="card">
        <div className="cl-count">
          <span><span className="big-num">{count}</span> <span className="muted">of {COUNTRY_TOTAL} countries</span></span>
          <span className="muted num">{((count / COUNTRY_TOTAL) * 100).toFixed(1)}%</span>
        </div>
        <div className="bar"><span style={{ width: `${(count / COUNTRY_TOTAL) * 100}%` }} /></div>
        <div className="muted cl-note">
          {territories > 0 && `Plus ${territories} ${territories === 1 ? 'territory' : 'territories'}. `}
          Everywhere you’ve ever been. Your flights don’t change this list.
        </div>
        <CountryMap visited={visited} />
      </div>
      {localOnly && <div className="set-msg cl-local">Saved on this device only. Cloud sync for countries needs a one-time database update (see the README).</div>}

      <div className="stack cl-controls">
        <input className="input" type="text" inputMode="search" enterKeyHint="search" placeholder="Search countries" aria-label="Search countries"
          autoComplete="off" autoCorrect="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <div className="seg">
          {FILTERS.map((f) => <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>
      </div>

      {!shown.length && (
        <div className="empty">{query.trim() ? `No matches for “${query.trim()}”.` : filter === 'been' ? 'Nothing marked yet. Switch to All and tap the countries you’ve been to.' : 'You’ve been everywhere!'}</div>
      )}
      {continents.map((name) => <Continent key={name} name={name} places={shown.filter((p) => p.continent === name)} visited={set} />)}
    </div>
  );
}

function Continent({ name, places, visited }: { name: string; places: Place[]; visited: Set<string> }) {
  if (!places.length) return null;
  const all = PLACES.filter((p) => p.continent === name && !p.territory);
  return (
    <section>
      <div className="section-title cl-continent">
        <span>{name}</span>
        {all.length > 0 && <span className="muted num">{all.filter((p) => visited.has(p.code)).length} / {all.length}</span>}
      </div>
      <div className="list">
        {places.map((p) => {
          const on = visited.has(p.code);
          return (
            <button key={p.code} className="row cl-row" role="checkbox" aria-checked={on} onClick={() => setVisited(p.code, !on)}>
              <span className="cl-flag" aria-hidden>{flagEmoji(p.code)}</span>
              <span className="grow">{p.name}{p.territory && <span className="faint cl-territory">Territory</span>}</span>
              <span className="cl-check" aria-hidden>{on && <CheckIcon />}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
