// Numbers shared by the lights and by whatever has to line up with them. Nothing here may import three.js.

/** The largest school of 2022-2026 (전주화정초, 2023). One fixed scale keeps years comparable. */
export const PEAK_STUDENTS = 1704;
/** Between these zooms the land gives way to the road map while the lights stay. */
export const STREET_FROM = 12, STREET_TO = 13;

export const ramp = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Pillar height in screen pixels for the largest school. */
export const pillarPixels = (zoom: number) => 230 + 40 * ramp(8.5, 12, zoom) + 230 * ramp(12.5, 16.5, zoom);

interface PillarViewport {
  zoom: number;
  scale: number;
  distanceScales: { unitsPerMeter: number[] };
  project(position: number[]): number[];
}
/** Distance in pixels from a screen point to a school's pillar, foot to top. */
export function pillarDistance(viewport: PillarViewport, school: { lng: number; lat: number; students: number | null }, x: number, y: number) {
  const meters = (pillarPixels(viewport.zoom) * (school.students ?? 0)) / PEAK_STUDENTS / viewport.scale / viewport.distanceScales.unitsPerMeter[2];
  const [ax, ay] = viewport.project([school.lng, school.lat, 0]), [bx, by] = viewport.project([school.lng, school.lat, meters]);
  const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}
