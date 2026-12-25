/** Where a place is on the picture of the province. scripts/build-province-picture.mjs takes the picture and notes the camera. */
import view from "../../components/sheet/province/view.json";
import { pillarPixels } from "../../components/world/scale";
import { toCommon } from "../geo/mercator";
import { BORDERS, MANIFEST } from "./data";

const { width, height, referenceDate, lights, origin, matrix, scale, zoom } = view;
export const PICTURE = { width, height, referenceDate, lights };

/** Height of the tallest light there has been, as on the map. */
const FULL_HEIGHT = pillarPixels(zoom) / scale, MOST = MANIFEST.indicators.students_total.schoolMax!;

function onPicture(x: number, y: number, z: number): [number, number] {
  const [px, py, w] = matrix.map((row) => row[0] * (x - origin[0]) + row[1] * (y - origin[1]) + row[2] * z + row[3]);
  return [px / w, py / w];
}

/** The foot of a school and the top of its light, in pixels of the picture. */
export function pictureSpot([lng, lat]: [number, number], students = 0) {
  const [cx, cy] = toCommon(lng, lat);
  const [x, y] = onPicture(cx, cy, 0), [topX, topY] = onPicture(cx, cy, (FULL_HEIGHT * students) / MOST);
  return { x, y, top: { x: topX, y: topY } };
}

/** Where the name of a 시군 stands clear of the lights. */
export function pictureLabel(code: string): { x: number; y: number } {
  const [lng, lat] = BORDERS.labels[code];
  return pictureSpot([lng, lat]);
}

/** The border of a 시군, one ring after the other: islands, and holes where another 시군 lies inside. */
export function pictureOutline(code: string): [number, number][][] {
  const top = BORDERS.tops.find((one) => one.code === code);
  if (!top) return [];
  return top.rings.map((end, i) => {
    const start = i ? top.rings[i - 1] : 0;
    return Array.from({ length: end - start }, (_, k) => {
      const at = (start + k) * 2;
      return onPicture(BORDERS.origin[0] + top.v[at] * BORDERS.scale, BORDERS.origin[1] + top.v[at + 1] * BORDERS.scale, 0);
    });
  });
}

/** Without the islands that lie behind the words of a preview. */
export const clearOfWords = (rings: [number, number][][]) => rings.filter((ring) => ring.some(([x, y]) => x > 440 || y > 300));
