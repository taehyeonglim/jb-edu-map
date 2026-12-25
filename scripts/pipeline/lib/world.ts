/**
 * The geometry behind public/world: which elevation tiles to use, how steep
 * the ground is, triangles for each 시군, and places for the names. Pure
 * functions; build-world.ts does the reading and writing.
 */
import { ShapeUtils, Vector2 } from "three";
import type { WorldAssets } from "../../../src/components/world/assets";
import type { RegionsFeatureCollection } from "../../../src/lib/geo/geo";
import { toCommon } from "../../../src/lib/geo/mercator";
import { pointInPolygon } from "./point-in-polygon";

export type Point = [number, number];
/** Whole map tiles from (x0, y0) up to but not including (x1, y1). */
export interface TileRange { z: number; x0: number; x1: number; y0: number; y1: number }

export function tilesAround([west, south, east, north]: readonly [number, number, number, number], z: number): TileRange {
  const n = 2 ** z;
  const column = (lng: number) => ((lng + 180) / 360) * n;
  const row = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  return { z, x0: Math.floor(column(west)), x1: Math.ceil(column(east)), y0: Math.floor(row(north)), y1: Math.ceil(row(south)) };
}

/** The same area one zoom deeper. Asking `tilesAround` again would cut it closer, and the two pictures would no longer lie on each other. */
export const finer = ({ z, x0, x1, y0, y1 }: TileRange): TileRange => ({ z: z + 1, x0: x0 * 2, x1: x1 * 2, y0: y0 * 2, y1: y1 * 2 });

/** The same area in deck.gl common space, where y grows north. */
export function boxOf({ z, x0, x1, y0, y1 }: TileRange) {
  const unit = 512 / 2 ** z;
  return { x0: x0 * unit, x1: x1 * unit, y0: 512 - y1 * unit, y1: 512 - y0 * unit };
}

/** Metres above the sea from "terrarium" coloured pixels (three bytes each). */
export function decodeTerrarium(rgb: Uint8Array): Float32Array {
  const heights = new Float32Array(rgb.length / 3);
  for (let i = 0; i < heights.length; i++) heights[i] = Math.max(0, rgb[i * 3] * 256 + rgb[i * 3 + 1] + rgb[i * 3 + 2] / 256 - 32768);
  return heights;
}

/** East and north part of the ground's normal for every pixel, two bytes each, 128 being upright. */
export function slopes(heights: Float32Array, width: number, height: number, metresPerPixel: number, exaggeration: number): Uint8Array {
  const at = (x: number, y: number) => heights[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  const out = new Uint8Array(width * height * 2);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const east = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
    const north = at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1) - at(x - 1, y + 1) - 2 * at(x, y + 1) - at(x + 1, y + 1);
    const dx = (east / 8 / metresPerPixel) * exaggeration, dy = (north / 8 / metresPerPixel) * exaggeration;
    const k = 0.5 / Math.hypot(dx, dy, 1), i = (y * width + x) * 2;
    out[i] = Math.round((0.5 - dx * k) * 255);
    out[i + 1] = Math.round((0.5 - dy * k) * 255);
  }
  return out;
}

/** One mesh for a list of polygons (outer ring first, then its holes), all rings closed as in GeoJSON. */
export function triangulate(polygons: Point[][][]): { v: number[]; idx: number[]; rings: number[] } {
  const v: number[] = [], idx: number[] = [], rings: number[] = [];
  for (const polygon of polygons) {
    const base = v.length / 2;
    const [outer, ...holes] = polygon.map((ring) => ring.slice(0, -1).map(([x, y]) => new Vector2(x, y)));
    for (const ring of [outer, ...holes]) {
      for (const { x, y } of ring) v.push(x, y);
      rings.push(v.length / 2);
    }
    for (const face of ShapeUtils.triangulateShape(outer, holes)) idx.push(...face.map((k) => k + base));
  }
  return { v, idx, rings };
}

/** Something that rises from (x, y) and covers `px` pixels of the screen above it. */
export interface Standing { x: number; y: number; px: number }
/** `scale` is pixels per unit; `tilt` shortens north-south distances the way the camera does. */
export interface LabelView { scale: number; tilt: number }

/** A name chip in pixels around its anchor: three letters of 14 px with their padding. */
const LABEL = { half: 27, below: 3, above: 22 };

/**
 * Finds a place for each name inside its own area that pillars cover as
 * little as possible, near the usual place and clear of the other names.
 */
export function placeLabels(
  regions: { code: string; rings: Point[][]; preferred: Point }[],
  standing: readonly Standing[],
  views: readonly LabelView[],
): Record<string, Point> {
  const placed: Record<string, Point> = {};
  const extent = (rings: Point[][]) => {
    const xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const size = (rings: Point[][]) => { const e = extent(rings); return (e.x1 - e.x0) * (e.y1 - e.y0); };
  /** The first view decides where a name belongs. In the others it is larger than some areas, so there only the pillars count. */
  const cost = (rings: Point[][], preferred: Point, [x, y]: Point) => views.reduce((sum, { scale, tilt }, view) => {
    const weight = view ? 0.4 : 1;
    for (const pillar of standing) {
      if (Math.abs(pillar.x - x) * scale >= LABEL.half) continue;
      const foot = (pillar.y - y) * scale * tilt;
      sum += weight * Math.max(0, Math.min(foot + pillar.px, LABEL.above) - Math.max(foot, -LABEL.below));
    }
    for (const [ox, oy] of Object.values(placed))
      if (Math.abs(ox - x) * scale < LABEL.half * 2 && Math.abs(oy - y) * scale * tilt < LABEL.above + LABEL.below) sum += 1000;
    if (view) return sum;
    for (const side of [-LABEL.half, LABEL.half]) for (const rise of [-LABEL.below, LABEL.above])
      if (!pointInPolygon([x + side / scale, y + rise / scale / tilt], { type: "Polygon", coordinates: rings })) sum += 60;
    return sum + 0.4 * Math.hypot((x - preferred[0]) * scale, (y - preferred[1]) * scale * tilt);
  }, 0);

  // Small areas have the fewest places to choose from, so they go first.
  for (const { code, rings, preferred } of [...regions].sort((a, b) => size(a.rings) - size(b.rings))) {
    const { x0, x1, y0, y1 } = extent(rings), step = 4 / views[0].scale;
    let best = { point: preferred, cost: cost(rings, preferred, preferred) };
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
      if (!pointInPolygon([x, y], { type: "Polygon", coordinates: rings })) continue;
      const here = cost(rings, preferred, [x, y]);
      if (here < best.cost) best = { point: [x, y], cost: here };
    }
    placed[code] = best.point;
  }
  return placed;
}

/** What is wrong with a built world.json, measured against the borders the map itself uses. */
export function checkWorld(world: WorldAssets, regions: RegionsFeatureCollection): string[] {
  const problems: string[] = [];
  const codes = regions.features.map((f) => f.properties.code).sort();
  const built = world.tops.map((top) => top.code).sort();
  if (codes.join() !== built.join()) problems.push(`areas ${built.join()} instead of ${codes.join()}`);
  const shoelace = (ring: readonly (readonly number[])[]) => Math.abs(ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return sum + x * ny - nx * y; }, 0)) / 2;
  for (const { properties: { code }, geometry } of regions.features) {
    const label = world.labels[code];
    if (!label || !pointInPolygon(label, geometry)) problems.push(`${code}: its name does not stand inside it`);
    const top = world.tops.find((t) => t.code === code);
    if (!top) continue;
    const at = (k: number) => [world.origin[0] + top.v[k * 2] * world.scale, world.origin[1] + top.v[k * 2 + 1] * world.scale];
    let filled = 0;
    for (let i = 0; i < top.idx.length; i += 3) filled += shoelace(top.idx.slice(i, i + 3).map(at));
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    const expected = polygons.reduce((sum, [outer, ...holes]) => {
      const area = (ring: number[][]) => shoelace(ring.map(([lng, lat]) => toCommon(lng, lat)));
      return sum + area(outer) - holes.reduce((all, hole) => all + area(hole), 0);
    }, 0);
    // The two borders are simplified differently, so they may differ a little.
    if (Math.abs(filled / expected - 1) > 0.03) problems.push(`${code}: triangles cover ${Math.round((filled / expected) * 100)}% of it`);
    const { x0, x1, y0, y1 } = world.relief;
    const outside = Array.from({ length: top.v.length / 2 }, (_, k) => at(k)).filter(([x, y]) => x < x0 || x > x1 || y < y0 || y > y1).length;
    if (outside) problems.push(`${code}: ${outside} points lie beyond the relief picture`);
  }
  return problems;
}
