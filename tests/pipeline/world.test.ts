import { describe, expect, it } from "vitest";
import type { WorldAssets } from "../../src/components/world/assets";
import { boxOf, checkWorld, decodeTerrarium, finer, placeLabels, slopes, tilesAround, triangulate, type Point } from "../../scripts/pipeline/lib/world";
import { toCommon } from "../../src/lib/geo/mercator";

const JEONBUK = [125.96651, 35.2992, 127.91147, 36.15642] as const;

describe("tilesAround", () => {
  it("covers the area with whole map tiles", () => {
    expect(tilesAround(JEONBUK, 10)).toEqual({ z: 10, x0: 870, x1: 876, y0: 401, y1: 405 });
  });

  it("names the common-space box those tiles fill", () => {
    const box = boxOf(tilesAround(JEONBUK, 10));
    expect(box).toEqual({ x0: 435, x1: 438, y0: 309.5, y1: 311.5 });
    const [west, south] = toCommon(JEONBUK[0], JEONBUK[1]), [east, north] = toCommon(JEONBUK[2], JEONBUK[3]);
    expect(west > box.x0 && east < box.x1 && south > box.y0 && north < box.y1).toBe(true);
  });
});

describe("finer", () => {
  it("takes the four tiles inside every tile, so that the finer picture lies exactly on the other one", () => {
    const coarse = tilesAround(JEONBUK, 10), fine = finer(coarse);
    expect(fine).toEqual({ z: 11, x0: 1740, x1: 1752, y0: 802, y1: 810 });
    expect(boxOf(fine)).toEqual(boxOf(coarse));
  });
});

describe("decodeTerrarium", () => {
  it("reads metres from the colour and keeps the sea at zero", () => {
    // 32768 is sea level; 1,614.5 m is 덕유산's height; the last pixel is 20 m under water.
    const [r, g] = [Math.floor((32768 + 1614) / 256), (32768 + 1614) % 256];
    const below = 32768 - 20;
    expect([...decodeTerrarium(Uint8Array.from([128, 0, 0, r, g, 128, Math.floor(below / 256), below % 256, 0]))]).toEqual([0, 1614.5, 0]);
  });
});

describe("slopes", () => {
  const plane = (rise: (x: number, y: number) => number) => Float32Array.from({ length: 25 }, (_, i) => rise(i % 5, Math.floor(i / 5)));
  const middle = (heights: Float32Array) => [...slopes(heights, 5, 5, 100, 1).slice(24, 26)];

  it("points straight up on flat ground", () => {
    expect(middle(plane(() => 300))).toEqual([128, 128]);
  });

  it("leans away from the way the ground rises", () => {
    // 100 m up per 100 m: the normal is (-0.707, 0) or (0, -0.707). Rows run from north to south.
    expect(middle(plane((x) => x * 100))).toEqual([37, 128]);
    expect(middle(plane((_, y) => -y * 100))).toEqual([128, 37]);
  });
});

describe("triangulate", () => {
  const area = (v: number[], idx: number[]) => {
    let sum = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = idx.slice(i, i + 3).map((k) => [v[k * 2], v[k * 2 + 1]]);
      sum += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    }
    return sum;
  };

  it("fills a polygon and leaves its hole open", () => {
    const outer: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], hole: Point[] = [[4, 4], [4, 6], [6, 6], [6, 4], [4, 4]];
    const mesh = triangulate([[outer, hole]]);
    expect(area(mesh.v, mesh.idx)).toBeCloseTo(96, 9);
    expect(mesh.rings).toEqual([4, 8]);
  });

  it("keeps separate islands apart", () => {
    const square = (x: number): Point[] => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]];
    const mesh = triangulate([[square(0)], [square(5)]]);
    expect(area(mesh.v, mesh.idx)).toBeCloseTo(2, 9);
    expect(mesh.rings).toEqual([4, 8]);
    expect(Math.max(...mesh.idx)).toBe(7);
  });
});

describe("placeLabels", () => {
  const square: Point[] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
  const views = [{ scale: 300, tilt: Math.SQRT1_2 }];
  const place = (standing: { x: number; y: number; px: number }[], regions = [{ code: "A", rings: [square], preferred: [0.5, 0.5] as Point }]) => placeLabels(regions, standing, views);

  it("leaves a name where it is when nothing stands in front of it", () => {
    expect(place([]).A).toEqual([0.5, 0.5]);
    expect(place([{ x: 0.05, y: 0.9, px: 100 }]).A).toEqual([0.5, 0.5]);
  });

  it("moves a name out from behind a town full of pillars, but not out of its own area", () => {
    const town = Array.from({ length: 40 }, (_, i) => ({ x: 0.4 + (i % 8) * 0.03, y: 0.4 + Math.floor(i / 8) * 0.03, px: 80 }));
    const [x, y] = place(town).A;
    expect(x > 0 && x < 1 && y > 0 && y < 1).toBe(true);
    const crossed = town.filter((p) => Math.abs((p.x - x) * 300) < 27 && (p.y - y) * 300 * Math.SQRT1_2 < 22 && (p.y - y) * 300 * Math.SQRT1_2 + p.px > -3);
    expect(crossed).toEqual([]);
  });

  it("keeps the whole chip inside its own area when the only empty place is a corner", () => {
    const wall = Array.from({ length: 60 }, (_, i) => ({ x: 0.12 + i * 0.013, y: 0.02, px: 200 }));
    const [x, y] = place(wall).A;
    for (const px of [-27, 27]) for (const up of [-3, 22]) {
      expect(x + px / 300).toBeGreaterThanOrEqual(0);
      expect(x + px / 300).toBeLessThanOrEqual(1);
      expect(y + up / 300 / Math.SQRT1_2).toBeGreaterThanOrEqual(0);
      expect(y + up / 300 / Math.SQRT1_2).toBeLessThanOrEqual(1);
    }
  });

  it("does not put two names on top of each other", () => {
    const two = placeLabels([
      { code: "A", rings: [square], preferred: [0.5, 0.5] },
      { code: "B", rings: [square], preferred: [0.5, 0.52] },
    ], [], views);
    const dx = Math.abs(two.A[0] - two.B[0]) * 300, dy = Math.abs(two.A[1] - two.B[1]) * 300 * Math.SQRT1_2;
    expect(dx >= 54 || dy >= 25).toBe(true);
  });
});

describe("checkWorld", () => {
  const region = (code: string, x: number) => ({
    type: "Feature" as const,
    properties: { code, name: code, bbox: [x, 35, x + 1, 36] as [number, number, number, number], labelPoint: [x + 0.5, 35.5] as Point },
    geometry: { type: "Polygon" as const, coordinates: [[[x, 35], [x + 1, 35], [x + 1, 36], [x, 36], [x, 35]]] },
  });
  const regions = { type: "FeatureCollection" as const, features: [region("A", 126), region("B", 127)] };
  const origin = toCommon(127, 35.5);
  const world = (): WorldAssets => ({
    origin, scale: 1e-5, relief: { x0: origin[0] - 3, x1: origin[0] + 3, y0: origin[1] - 3, y1: origin[1] + 3 }, outline: [], lines: [],
    tops: regions.features.map(({ properties, geometry }) => ({
      code: properties.code,
      ...triangulate([geometry.coordinates.map((ring) => ring.map(([lng, lat]): Point => { const [x, y] = toCommon(lng, lat); return [Math.round((x - origin[0]) * 1e5), Math.round((y - origin[1]) * 1e5)]; }))]),
    })),
    labels: { A: [126.4, 35.4], B: [127.6, 35.6] },
  });

  it("accepts ground that matches the map", () => {
    expect(checkWorld(world(), regions)).toEqual([]);
  });

  it("notices a missing area, a hole in the ground, a stray name and ground beyond the picture", () => {
    const missing = world(); missing.tops.pop();
    expect(checkWorld(missing, regions).join()).toContain("B");
    const torn = world(); torn.tops[0].idx = torn.tops[0].idx.slice(3);
    expect(checkWorld(torn, regions).join()).toContain("A");
    const stray = world(); stray.labels.A = [127.5, 35.5];
    expect(checkWorld(stray, regions).join()).toContain("A");
    const narrow = world(); narrow.relief.x1 = origin[0] + 0.5;
    expect(checkWorld(narrow, regions).join()).toContain("B");
  });
});
