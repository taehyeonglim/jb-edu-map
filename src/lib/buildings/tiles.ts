export const BUILDING_ZOOM = 16;
const N = 2 ** BUILDING_ZOOM;
const xOf = (lng: number) => Math.floor((lng + 180) / 360 * N);
const yOf = (lat: number) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N);
// Derived from public/data/regions.geojson, including coastal islands; one tile margin.
export const TILE_RANGE = { minX: xOf(125.96651) - 1, maxX: xOf(127.91147) + 1, minY: yOf(36.15642) - 1, maxY: yOf(35.2992) + 1 };
export function tileBounds(x: number, y: number): [number, number, number, number] {
  const lat = (row: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / N))) * 180 / Math.PI;
  return [x / N * 360 - 180, lat(y + 1), (x + 1) / N * 360 - 180, lat(y)];
}
const sw = tileBounds(TILE_RANGE.minX, TILE_RANGE.maxY);
const ne = tileBounds(TILE_RANGE.maxX, TILE_RANGE.minY);
export const BUILDING_EXTENT: [number, number, number, number] = [sw[0], sw[1], ne[2], ne[3]];
