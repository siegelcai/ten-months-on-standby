import countries from 'i18n-iso-countries';
import { describe, expect, it } from 'vitest';
import { CA_PROVINCES, countCountries, COUNTRY_TOTAL, matchesPlace, PLACES, US_STATES } from '../world';

const find = (q: string) => PLACES.filter((p) => matchesPlace(p, q)).map((p) => p.code);

describe('world', () => {
  it('lists every ISO country and territory exactly once (Palestine is part of Israel here), with distinct names', () => {
    expect(PLACES.map((p) => p.code).sort()).toEqual(Object.keys(countries.getAlpha2Codes()).filter((c) => c !== 'PS').sort());
    expect(new Set(PLACES.map((p) => p.name)).size).toBe(PLACES.length);
    expect(COUNTRY_TOTAL).toBe(196); // 193 UN members, Vatican City, Taiwan, Kosovo
  });

  it('keeps states, provinces and uncounted places out of the country count', () => {
    expect(US_STATES.filter((p) => !p.territory).length).toBe(50);
    expect(CA_PROVINCES.filter((p) => !p.territory).length).toBe(10);
    expect(new Set([...PLACES, ...US_STATES, ...CA_PROVINCES].map((p) => p.code)).size).toBe(PLACES.length + 51 + 13);
    expect(countCountries(['US', 'US-CA', 'CA-ON', 'GL'])).toBe(1);
  });

  it('finds countries by everyday, formal and unaccented names', () => {
    expect(find('usa')).toEqual(['US']);
    expect(find('united kingdom')).toEqual(['GB']);
    expect(find('cote d')).toEqual(['CI']);
    expect(find('ivory')).toEqual(['CI']);
    expect(find('palestine')).toEqual(['IL']);
    expect(find('jp')).toEqual(['JP']);
    expect(find('zzz')).toEqual([]);
  });
});
