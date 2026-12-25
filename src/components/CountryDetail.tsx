import { useMemo } from 'react';
import { airport } from '../lib/airports';
import { prettyDate } from '../lib/format';
import { countryName, countryVisits, flagEmoji } from '../lib/stats';
import { liveFlights, useStore } from '../lib/store';
import FlightRow from './FlightRow';
import Sheet from './Sheet';
import './countries.css';

/** One visited country: when you first flew there, the airports you used, and every flight. */
export default function CountryDetail({ code, depth }: { code: string; depth: number }) {
  const flights = useStore((s) => liveFlights(s));
  const v = useMemo(() => countryVisits(flights).find((c) => c.code === code), [flights, code]);
  const name = countryName(code);
  if (!v) return <Sheet depth={depth} title={name}><div className="empty">No flown flights to {name} yet.</div></Sheet>;
  return (
    <Sheet depth={depth} title="Country">
      <div className="cd-hero">
        <div className="cd-flag" aria-hidden>{flagEmoji(code)}</div>
        <h1>{name}</h1>
        <div className="muted">First flight {prettyDate(v.first)}</div>
      </div>
      <div className="facts cd-facts">
        <div><div className="v num">{v.flights.length}</div><div className="l">Flight{v.flights.length === 1 ? '' : 's'}</div></div>
        <div><div className="v num">{v.airports.length}</div><div className="l">Airport{v.airports.length === 1 ? '' : 's'}</div></div>
        <div><div className="v num">{prettyDate(v.last, { month: 'short', year: 'numeric' })}</div><div className="l">Latest flight</div></div>
      </div>
      <div className="section-title">Airports</div>
      <div className="list">
        {v.airports.map((c) => (
          <div className="row" key={c.key}>
            <span className="code" style={{ width: 48 }}>{c.key}</span>
            <span className="grow muted">{airport(c.key)?.city || airport(c.key)?.name}</span>
            <span className="num muted">{c.count}×</span>
          </div>
        ))}
      </div>
      <div className="section-title">Flights</div>
      <div className="list">{v.flights.map((f) => <FlightRow key={f.id} f={f} />)}</div>
    </Sheet>
  );
}
