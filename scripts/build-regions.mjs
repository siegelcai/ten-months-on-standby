// Extracts US state and Canadian province shapes from Natural Earth (public domain).
// Source: https://github.com/nvkelso/natural-earth-vector → geojson/ne_50m_admin_1_states_provinces.geojson
// Usage: node scripts/build-regions.mjs ne_50m_admin_1_states_provinces.geojson src/data/regions.json
import { readFileSync, writeFileSync } from 'node:fs';

const [, , src, out] = process.argv;
const round = (n) => Math.round(n * 100) / 100;
const ring = (r) => r.map(([x, y]) => [round(x), round(y)]).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
const features = JSON.parse(readFileSync(src, 'utf8')).features
  .filter((f) => ['USA', 'CAN'].includes(f.properties.adm0_a3))
  .map((f) => {
    const g = f.geometry;
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((p) => p.map(ring).filter((r) => r.length >= 4)).filter((p) => p.length);
    return { type: 'Feature', id: f.properties.iso_3166_2, properties: null, geometry: { type: 'MultiPolygon', coordinates: polys } };
  })
  .sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features }));
