import { useMemo, useState } from 'react';
import { flagEmoji } from '../lib/stats';
import { openModal } from '../lib/nav';
import { useStore, visitedCountries } from '../lib/store';
import { CA_PROVINCES, matchesPlace, PLACES, US_STATES, type Place } from '../lib/world';
import CountryMap from './CountryMap';
import { CheckIcon } from './icons';
import './countries.css';
import './passport.css';

type Filter = 'all' | 'been' | 'not';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'been', label: 'Been' }, { id: 'not', label: 'Not yet' }];
type View = 'countries' | 'states' | 'provinces';
/** `extra` names the places that can be marked but aren't in the total. */
const VIEWS: { id: View; label: string; noun: string; places: Place[]; extra: [one: string, many: string] }[] = [
  { id: 'countries', label: 'Countries', noun: 'countries', places: PLACES, extra: ['territory', 'territories'] },
  { id: 'states', label: 'US states', noun: 'states', places: US_STATES, extra: ['federal district', 'federal districts'] },
  { id: 'provinces', label: 'Provinces', noun: 'provinces', places: CA_PROVINCES, extra: ['territory', 'territories'] },
];

/** Lifetime checklist of countries, US states and Canadian provinces (each with its own count), marked by hand. Independent of the flight log. */
export default function CountriesScreen() {
  const visited = useStore((s) => visitedCountries(s));
  const localOnly = useStore((s) => !!s.sync.user && !!s.sync.countriesUnavailable);
  const [viewId, setViewId] = useState<View>('countries');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const set = useMemo(() => new Set(visited), [visited]);

  const { noun, places, extra } = VIEWS.find((v) => v.id === viewId)!;
  const total = places.filter((p) => !p.territory).length;
  const groups = [...new Set(places.map((p) => p.continent))];
  const been = places.filter((p) => set.has(p.code));
  const count = been.filter((p) => !p.territory).length;
  const extras = been.length - count;
  const shown = places.filter((p) => (filter === 'all' || set.has(p.code) === (filter === 'been')) && matchesPlace(p, query));

  return (
    <div className="screen">
      <div className="screen-header"><h1 className="screen-title">Countries</h1></div>
      <div className="seg cl-views">
        {VIEWS.map((v) => <button key={v.id} aria-pressed={viewId === v.id} onClick={() => { setViewId(v.id); setQuery(''); }}>{v.label}</button>)}
      </div>

      <div className="card">
        <div className="cl-count">
          <span><span className="big-num">{count}</span> <span className="muted">of {total} {noun}</span></span>
          <span className="muted num">{((count / total) * 100).toFixed(1)}%</span>
        </div>
        <div className="bar"><span style={{ width: `${(count / total) * 100}%` }} /></div>
        <div className="muted cl-note">
          {extras > 0 && `Plus ${extras} ${extra[extras === 1 ? 0 : 1]}. `}
          Everywhere you’ve ever been. Your flights don’t change this list.
        </div>
        {viewId === 'countries' && <CountryMap visited={been.map((p) => p.code)} />}
      </div>
      {localOnly && <div className="set-msg cl-local">Saved on this device only. Cloud sync for countries needs a one-time database update (see the README).</div>}

      <div className="stack cl-controls">
        <input className="input" type="text" inputMode="search" enterKeyHint="search" placeholder={`Search ${noun}`} aria-label={`Search ${noun}`}
          autoComplete="off" autoCorrect="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <div className="seg">
          {FILTERS.map((f) => <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>
      </div>

      {!shown.length && (
        <div className="empty">{query.trim() ? `No matches for “${query.trim()}”.` : filter === 'been' ? `Nothing marked yet. Switch to All and tap the ${noun} you’ve been to.` : 'You’ve been everywhere!'}</div>
      )}
      {groups.map((name) => (
        <Group key={name} name={name} all={places.filter((p) => p.continent === name && !p.territory)} places={shown.filter((p) => p.continent === name)} visited={set} />
      ))}
    </div>
  );
}

function Group({ name, all, places, visited }: { name: string; all: Place[]; places: Place[]; visited: Set<string> }) {
  const saved = useStore((s) => s.countries);
  if (!places.length) return null;
  return (
    <section>
      <div className="section-title cl-continent">
        <span>{name}</span>
        {all.length > 0 && <span className="muted num">{all.filter((p) => visited.has(p.code)).length} / {all.length}</span>}
      </div>
      <div className="list">
        {places.map((p) => {
          const on = visited.has(p.code);
          const year = saved[p.code]?.year;
          return (
            <button key={p.code} className="row cl-row" aria-haspopup="dialog" aria-pressed={on} onClick={() => openModal({ type: 'place', code: p.code })}>
              {p.code.length === 2
                ? <span className="cl-flag" aria-hidden>{flagEmoji(p.code)}</span>
                : <span className="cl-code code" aria-hidden>{p.code.slice(3)}</span>}
              <span className="grow">{p.name}{p.territory && p.code.length === 2 && <span className="faint cl-territory">Territory</span>}</span>
              {on && <span className={`cl-year num${year ? '' : ' add'}`}>{year ?? 'Add year'}</span>}
              <span className="cl-check" aria-hidden>{on && <CheckIcon />}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
