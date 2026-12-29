import { describe, expect, it } from 'vitest';
import { mapData, WIDTH, type MapView } from '../mapShapes';
import { CA_PROVINCES, PLACES, US_STATES } from '../world';

const lists = { countries: PLACES, states: US_STATES, provinces: CA_PROVINCES };

describe('map shapes', () => {
  it.each(Object.keys(lists) as MapView[])('puts every place in the %s list on the map exactly once', (view) => {
    const { shapes, height } = mapData(view);
    const codes = new Set(lists[view].map((p) => p.code));
    expect(shapes.map((s) => s.code).filter((c) => codes.has(c)).sort()).toEqual([...codes].sort());
    for (const s of shapes) {
      expect(s.x >= 0 && s.x <= WIDTH && s.y >= 0 && s.y <= height, s.code).toBe(true);
    }
  });

  it('separates overseas territories from the country that contains them', () => {
    const at = (code: string) => mapData('countries').shapes.find((s) => s.code === code)!;
    expect(at('GF').x).toBeLessThan(at('FR').x - 100);
    expect(at('SJ').y).toBeLessThan(at('NO').y);
  });
});
