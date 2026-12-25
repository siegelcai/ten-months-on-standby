import { useState } from 'react';
import { openModal } from '../lib/nav';
import { countryName, flagEmoji, type CountryVisit } from '../lib/stats';
import './countries.css';

const COLLAPSED = 20; // five rows of four

/** Grid of large flags, one per visited country. Tap a flag for that country's page. */
export default function FlagWall({ visits }: { visits: CountryVisit[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? visits : visits.slice(0, COLLAPSED);
  return (
    <>
      <div className="flag-wall">
        {shown.map((v) => (
          <button key={v.code} onClick={() => openModal({ type: 'country', code: v.code })}>
            <span className="f" aria-hidden>{flagEmoji(v.code)}</span>
            <span className="n">{countryName(v.code)}</span>
            <span className="c num">{v.flights.length} flight{v.flights.length === 1 ? '' : 's'}</span>
          </button>
        ))}
      </div>
      {visits.length > COLLAPSED && (
        <button className="btn btn-block flag-more" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${visits.length} flags`}</button>
      )}
    </>
  );
}
