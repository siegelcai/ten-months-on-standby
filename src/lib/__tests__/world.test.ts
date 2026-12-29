import countries from 'i18n-iso-countries';
import { describe, expect, it } from 'vitest';
import { COUNTRY_TOTAL, matchesPlace, PLACES } from '../world';

const find = (q: string) => PLACES.filter((p) => matchesPlace(p, q)).map((p) => p.code);

describe('world', () => {
  it('lists every ISO country and territory exactly once, with distinct names', () => {
    expect(PLACES.map((p) => p.code).sort()).toEqual(Object.keys(countries.getAlpha2Codes()).sort());
    expect(new Set(PLACES.map((p) => p.name)).size).toBe(PLACES.length);
    expect(COUNTRY_TOTAL).toBe(197); // 193 UN members, 2 observers, Taiwan, Kosovo
  });

  it('finds countries by everyday, formal and unaccented names', () => {
    expect(find('usa')).toEqual(['US']);
    expect(find('united kingdom')).toEqual(['GB']);
    expect(find('cote d')).toEqual(['CI']);
    expect(find('ivory')).toEqual(['CI']);
    expect(find('jp')).toEqual(['JP']);
    expect(find('zzz')).toEqual([]);
  });
});
