import { describe, expect, it } from 'vitest';
import { countryName, countryVisits } from '../stats';
import type { Flight } from '../types';

const fl = (id: string, date: string, from: string, to: string, extra: Partial<Flight> = {}): Flight =>
  ({ id, tripId: null, date, flightNumber: 'AC1', airline: 'Air Canada', from, to, outcome: 'cleared', distanceKm: 1, updatedAt: '', ...extra });

describe('countryVisits', () => {
  it('counts a domestic flight once and tracks first/last dates', () => {
    const v = countryVisits([fl('b', '2026-02-01', 'YVR', 'NRT'), fl('a', '2026-01-01', 'YYZ', 'YVR')]);
    expect(v.map((c) => [c.code, c.flights.length, c.first, c.last])).toEqual([
      ['CA', 2, '2026-01-01', '2026-02-01'],
      ['JP', 1, '2026-02-01', '2026-02-01'],
    ]);
    expect(v[0].airports).toEqual([{ key: 'YVR', count: 2 }, { key: 'YYZ', count: 1 }]);
  });

  it('ignores bumped flights and unknown airports', () => {
    expect(countryVisits([fl('a', '2026-01-01', 'YYZ', 'LHR', { outcome: 'bumped' }), fl('b', '2026-01-02', '???', '???')])).toEqual([]);
  });
});

it('uses everyday country names', () => {
  expect(['KR', 'JP', 'LA'].map(countryName)).toEqual(['South Korea', 'Japan', 'Laos']);
});
