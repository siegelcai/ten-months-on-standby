import { flagEmoji } from '../lib/stats';
import { closeModal } from '../lib/nav';
import { setVisited, useStore } from '../lib/store';
import { placeByCode } from '../lib/world';
import Sheet from './Sheet';
import './countries.css';

const SPAN = 100; // years offered, newest first

/** Mark a place as visited by picking the year, or change the year / remove one that's already marked. */
export default function PlaceSheet({ code, depth }: { code: string; depth: number }) {
  const saved = useStore((s) => s.countries[code]);
  const place = placeByCode(code);
  if (!place) return null;
  const on = !!saved && !saved.deleted;
  const thisYear = new Date().getFullYear();
  const save = (year: number | null) => { setVisited(code, true, year); closeModal(); };
  return (
    <Sheet depth={depth} title={on ? 'Edit place' : 'Add place'}>
      <div className="pl-hero">
        <span className="pl-flag" aria-hidden>{flagEmoji(code.slice(0, 2))}</span>
        <h1>{place.name}</h1>
        <div className="muted">What year did you go?</div>
      </div>
      <div className="stack">
        <button className="btn btn-block" aria-pressed={on && !saved.year} onClick={() => save(null)}>{on && saved.year ? 'Clear the year' : 'I don’t remember'}</button>
        {on && <button className="btn btn-block btn-danger" onClick={() => { setVisited(code, false); closeModal(); }}>Remove {place.name}</button>}
      </div>
      <div className="pl-years">
        {Array.from({ length: SPAN }, (_, i) => thisYear - i).map((y) => (
          <button key={y} className="num" aria-pressed={on && saved.year === y} onClick={() => save(y)}>{y}</button>
        ))}
      </div>
    </Sheet>
  );
}
