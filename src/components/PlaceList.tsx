import { useMemo, useState } from 'react';
import type { MapView } from '../lib/mapShapes';
import { openModal } from '../lib/nav';
import { flagEmoji } from '../lib/stats';
import { useStore, visitedCountries } from '../lib/store';
import { matchesPlace, PLACE_SETS, type Place } from '../lib/world';
import { CheckIcon } from './icons';
import Sheet from './Sheet';
import './countries.css';

type Filter = 'all' | 'been' | 'not';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'been', label: 'Been' }, { id: 'not', label: 'Not yet' }];

/** Searchable checklist behind the Countries map. */
export default function PlaceList({ view, depth }: { view: MapView; depth: number }) {
  const visited = useStore((s) => visitedCountries(s));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const set = useMemo(() => new Set(visited), [visited]);

  const { label, noun, places } = PLACE_SETS[view];
  const groups = [...new Set(places.map((p) => p.continent))];
  const shown = places.filter((p) => (filter === 'all' || set.has(p.code) === (filter === 'been')) && matchesPlace(p, query));

  return (
    <Sheet depth={depth} title={label}>
      <div className="stack">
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
    </Sheet>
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
