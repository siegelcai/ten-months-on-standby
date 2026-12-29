import { geoAlbersUsa, geoConicConformal, geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon, Position } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import world from 'world-atlas/countries-50m.json';
import regions from '../data/regions.json';
import { numericToAlpha2 } from './stats';

export type MapView = 'countries' | 'states' | 'provinces';
/** One place, projected into map units (the map is WIDTH units wide). */
export interface MapShape {
  code: string;
  d: string; // SVG path; empty for places too small for the source data (drawn as a dot)
  x: number; // label / dot position: centre of the largest piece
  y: number;
  w: number; // size of the largest piece
  h: number;
}
export interface MapData { width: number; height: number; shapes: MapShape[] }

export const WIDTH = 1000;

/** Areas without an ISO number in world-atlas, filed under the place that covers them in the checklist. */
const BY_NAME: Record<string, string> = { Kosovo: 'XK', Somaliland: 'SO', 'N. Cyprus': 'CY' };

/** world-atlas draws these as part of the parent country: [parent, code, west, south, east, north]. */
const SPLIT: [string, string, number, number, number, number][] = [
  ['FR', 'GF', -56, 1, -50, 7], ['FR', 'GP', -62, 15.7, -60.9, 16.6], ['FR', 'MQ', -61.4, 14.2, -60.7, 15],
  ['FR', 'RE', 55, -22, 56, -20], ['FR', 'YT', 44.8, -13.2, 45.5, -12.4],
  ['NO', 'SJ', -10, 70.5, 35, 82], ['NL', 'BQ', -69, 11.8, -62, 18],
];
/** Places missing from world-atlas at this scale. */
const POINTS: Record<string, [lon: number, lat: number]> = {
  TV: [179.2, -8.5], TK: [-171.8, -9.2], GI: [-5.35, 36.14], CX: [105.63, -10.49], CC: [96.83, -12.17], BV: [3.36, -54.42], UM: [166.65, 19.3],
};

const polygons = (g: Geometry | null): Position[][][] =>
  g?.type === 'Polygon' ? [(g as Polygon).coordinates] : g?.type === 'MultiPolygon' ? (g as MultiPolygon).coordinates : [];

function worldPolygons(): Map<string, Position[][][]> {
  const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const out = new Map<string, Position[][][]>();
  const add = (code: string, p: Position[][]) => { const l = out.get(code); if (l) l.push(p); else out.set(code, [p]); };
  for (const f of feature(topo, topo.objects.countries).features) {
    const code = BY_NAME[f.properties.name] ?? (f.id ? numericToAlpha2(String(f.id).padStart(3, '0')) : '');
    if (!code) continue;
    const splits = SPLIT.filter((s) => s[0] === code);
    for (const p of polygons(f.geometry)) {
      const [lon, lat] = p[0][0];
      add(splits.find(([, , w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n)?.[1] ?? code, p);
    }
  }
  return out;
}

function project(polys: Map<string, Position[][][]>, projection: GeoProjection, points: typeof POINTS = {}): MapData {
  const all: FeatureCollection = {
    type: 'FeatureCollection',
    features: [...polys.values()].map((coordinates): Feature => ({ type: 'Feature', properties: null, geometry: { type: 'MultiPolygon', coordinates } })),
  };
  // The whole globe for the world, so islands near the antimeridian aren't cut off.
  const frame = Object.keys(points).length ? { type: 'Sphere' as const } : all;
  projection.fitWidth(WIDTH, frame);
  const path = geoPath(projection).digits(2);
  const shapes = [...polys].map(([code, coordinates]): MapShape => {
    let best = -1, main: Polygon = { type: 'Polygon', coordinates: coordinates[0] };
    for (const c of coordinates) {
      const poly: Polygon = { type: 'Polygon', coordinates: c };
      const a = path.area(poly);
      if (a > best) { best = a; main = poly; }
    }
    const [[x0, y0], [x1, y1]] = path.bounds(main);
    const [x, y] = path.centroid(main);
    return { code, d: path({ type: 'MultiPolygon', coordinates }) ?? '', x, y, w: x1 - x0, h: y1 - y0 };
  });
  for (const [code, at] of Object.entries(points)) {
    if (polys.has(code)) continue;
    const [x, y] = projection(at)!;
    shapes.push({ code, d: '', x, y, w: 0, h: 0 });
  }
  return { width: WIDTH, height: path.bounds(frame)[1][1], shapes };
}

const regionPolygons = (prefix: string) =>
  new Map((regions as unknown as FeatureCollection).features.filter((f) => String(f.id).startsWith(prefix)).map((f) => [String(f.id), polygons(f.geometry)]));

const cache: Partial<Record<MapView, MapData>> = {};
export function mapData(view: MapView): MapData {
  return (cache[view] ??= view === 'countries' ? project(worldPolygons(), geoNaturalEarth1(), POINTS)
    : view === 'states' ? project(regionPolygons('US-'), geoAlbersUsa())
    : project(regionPolygons('CA-'), geoConicConformal().parallels([50, 70]).rotate([96, 0])));
}
