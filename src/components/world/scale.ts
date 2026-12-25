// Numbers shared by the scene and by whatever has to line up with it. Nothing here may import three.js.

/** Between these zooms the land gives way to the road map while the lights stay. Any later, its folds would outdo the lights and lie across the streets. */
export const STREET_FROM = 10.8, STREET_TO = 11.8;

/** From here on the land is large enough for its finer picture. Further out, the smaller folds in it would only be noise. */
export const FINE_FROM = 9.5;
/** Whether the finer picture would show: not from far away, and not once the road map lies over the land. */
export const wantsFineLand = (zoom: number, roads: boolean) => zoom >= FINE_FROM && !(roads && zoom >= STREET_TO);

/** How long the lights take to come down at first, and to follow a new state later. */
export const ARRIVE_MS = 3200, CHANGE_MS = 1100;
/** The pace at which they do it. */
export const soft = (t: number) => t * t * (3 - 2 * t);

export const ramp = (from: number, to: number, value: number) => {
  return soft(Math.min(1, Math.max(0, (value - from) / (to - from))));
};

/** On a lower screen than this, such as a phone on its side, all pillars are shorter by the same share. */
const LOW = 600;

/** Length in pixels, seen from the side, of the pillar of the largest value. It grows a little when zooming in, never the ratios. */
export const pillarPixels = (zoom: number, height = LOW) =>
  Math.min(1, height / LOW) * (230 + 40 * ramp(8.5, 12, zoom) + 230 * ramp(12.5, 16.5, zoom));

interface PillarViewport {
  height: number;
  zoom: number;
  scale: number;
  distanceScales: { unitsPerMeter: number[] };
  project(position: number[]): number[];
}

/** Foot and top on screen of a pillar that has `share` (0..1) of the full height. */
export function pillarOnScreen(viewport: PillarViewport, { lng, lat }: { lng: number; lat: number }, share: number) {
  const meters = (pillarPixels(viewport.zoom, viewport.height) * share) / viewport.scale / viewport.distanceScales.unitsPerMeter[2];
  const [x, y] = viewport.project([lng, lat, 0]), [topX, topY] = viewport.project([lng, lat, meters]);
  return { foot: [x, y] as [number, number], top: [topX, topY] as [number, number] };
}

/** Half the width of a pillar in pixels: anywhere on it is equally right. */
const PILLAR_PX = 3;

/** The school whose pillar is at a point of the screen, within `radius` pixels of it. */
export function pillarAt<T extends { lng: number; lat: number }>(viewport: PillarViewport, schools: readonly T[], shareOf: (school: T) => number, x: number, y: number, radius: number): T | null {
  let best: { school: T; distance: number; footY: number; share: number } | null = null;
  for (const school of schools) {
    const share = shareOf(school), { foot, top } = pillarOnScreen(viewport, school, share);
    const dx = top[0] - foot[0], dy = top[1] - foot[1];
    const along = Math.min(1, Math.max(0, ((x - foot[0]) * dx + (y - foot[1]) * dy) / (dx * dx + dy * dy || 1)));
    const distance = Math.max(0, Math.hypot(foot[0] + along * dx - x, foot[1] + along * dy - y) - PILLAR_PX);
    if (distance > radius) continue;
    // Where pillars cover each other, the one in front is the one that is seen. Of two schools on one point, the lower: the other one can still be pressed above it.
    const level = best !== null && Math.abs(distance - best.distance) < 0.5;
    if (!best || (level ? foot[1] > best.footY || (foot[1] === best.footY && share < best.share) : distance < best.distance)) best = { school, distance, footY: foot[1], share };
  }
  return best?.school ?? null;
}
