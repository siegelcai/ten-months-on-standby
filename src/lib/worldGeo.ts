import type { Feature, Geometry } from 'geojson';
import { feature, merge } from 'topojson-client';
import type { GeometryCollection, GeometryObject, MultiPolygon, Polygon, Topology } from 'topojson-specification';
import { numericToAlpha2 } from './stats';

/** Areas without an ISO number in world-atlas, filed under the place that covers them in the checklist. */
const BY_NAME: Record<string, string> = { Kosovo: 'XK', Somaliland: 'SO', 'N. Cyprus': 'CY' };

export type CountryFeature = Feature<Geometry | null, { code: string }>;

/** Country shapes tagged with the app's country code ('' if none). Shapes sharing a code are joined, with no border between them. */
export function countryFeatures(atlas: unknown): CountryFeature[] {
  const topo = atlas as Topology<{ countries: GeometryCollection }>;
  const shape = (g: GeometryObject) => (feature(topo, g) as Feature<Geometry | null>).geometry;
  const byCode = new Map<string, (Polygon | MultiPolygon)[]>();
  const out: CountryFeature[] = [];
  for (const g of topo.objects.countries.geometries) {
    const code = BY_NAME[(g.properties as { name?: string } | undefined)?.name ?? ''] ?? (g.id ? numericToAlpha2(String(g.id).padStart(3, '0')) : '');
    if (!code) { out.push({ type: 'Feature', properties: { code }, geometry: shape(g) }); continue; }
    const polygon = g as Polygon | MultiPolygon;
    const l = byCode.get(code);
    if (l) l.push(polygon); else byCode.set(code, [polygon]);
  }
  for (const [code, gs] of byCode) {
    out.push({ type: 'Feature', properties: { code }, geometry: gs.length === 1 ? shape(gs[0]) : merge(topo, gs as Parameters<typeof merge>[1]) });
  }
  return out;
}
