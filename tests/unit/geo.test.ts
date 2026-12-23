import { describe, expect, it } from "vitest";
import type { Feature, MultiPolygon } from "geojson";

import {
  isRegionCode,
  PROVINCE_CODE,
  REGION_CODES,
  regionName,
  REGIONS,
} from "@/lib/geo/regions";
import {
  bboxOf,
  outlineOf,
  ringsOf,
  splitRegionIslands,
  unionBbox,
  type RegionFeature,
  type RegionsFeatureCollection,
} from "@/lib/geo/geo";

describe("REGIONS", () => {
  it("has exactly 14 entries", () => {
    expect(REGIONS).toHaveLength(14);
  });

  it("has unique codes", () => {
    const codes = REGIONS.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("REGION_CODES mirrors REGIONS codes in order", () => {
    expect(REGION_CODES).toEqual(REGIONS.map((r) => r.code));
  });

  it("PROVINCE_CODE is 52000", () => {
    expect(PROVINCE_CODE).toBe("52000");
  });

  it("isRegionCode narrows known codes and rejects unknown ones", () => {
    expect(isRegionCode("52110")).toBe(true);
    expect(isRegionCode("52800")).toBe(true);
    expect(isRegionCode("99999")).toBe(false);
    expect(isRegionCode("52000")).toBe(false); // province code is not a region code
  });

  it("regionName returns the Korean name for a known code", () => {
    expect(regionName("52110")).toBe("전주시");
    expect(regionName("52130")).toBe("군산시");
    expect(regionName("52800")).toBe("부안군");
  });
});

function rectFeature(
  code: string,
  [minLng, minLat, maxLng, maxLat]: [number, number, number, number],
): RegionFeature {
  return {
    type: "Feature",
    properties: {
      code,
      name: code,
      bbox: [minLng, minLat, maxLng, maxLat],
      labelPoint: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
    },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [minLng, minLat],
          [maxLng, minLat],
          [maxLng, maxLat],
          [minLng, maxLat],
          [minLng, minLat],
        ],
      ],
    },
  };
}

describe("ringsOf", () => {
  it("returns the single ring of a Polygon feature", () => {
    const feature = rectFeature("A", [0, 0, 1, 1]);
    const rings = ringsOf(feature);
    expect(rings).toHaveLength(1);
    expect(rings[0]).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]);
  });

  it("returns one ring per part of a MultiPolygon feature", () => {
    const feature: Feature<MultiPolygon, RegionFeature["properties"]> = {
      type: "Feature",
      properties: {
        code: "B",
        name: "B",
        bbox: [0, 0, 3, 1],
        labelPoint: [0.5, 0.5],
      },
      geometry: {
        type: "MultiPolygon",
        coordinates: [
          [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
              [0, 0],
            ],
          ],
          [
            [
              [2, 0],
              [3, 0],
              [3, 1],
              [2, 1],
              [2, 0],
            ],
          ],
        ],
      },
    };
    const rings = ringsOf(feature);
    expect(rings).toHaveLength(2);
    expect(rings[0][0]).toEqual([0, 0]);
    expect(rings[1][0]).toEqual([2, 0]);
  });
});

describe("bboxOf", () => {
  it("computes the bounding box from geometry, ignoring properties.bbox", () => {
    const feature = rectFeature("A", [1, 2, 3, 4]);
    // Deliberately wrong properties.bbox: bboxOf must derive from geometry.
    (feature.properties as unknown as { bbox: unknown }).bbox = [0, 0, 0, 0];
    expect(bboxOf(feature)).toEqual([1, 2, 3, 4]);
  });
});

describe("unionBbox", () => {
  it("unions the bbox of multiple region features", () => {
    const a = rectFeature("A", [0, 0, 1, 1]);
    const b = rectFeature("B", [2, 2, 3, 3]);
    expect(unionBbox([a, b])).toEqual([0, 0, 3, 3]);
  });

  it("throws on an empty feature list", () => {
    expect(() => unionBbox([])).toThrow();
  });
});

// Task 6, Section C.1 — 섬은 평면으로: splits each region's MultiPolygon into
// its single largest-area part (`main`) plus whatever's left (`islands`).
describe("splitRegionIslands", () => {
  /** A closed square ring [x,y]..[x+size,y+size], CCW winding. */
  function square(x: number, y: number, size: number): [number, number][] {
    return [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ];
  }

  function multiPolygonFeature(code: string, parts: [number, number][][]): RegionFeature {
    return {
      type: "Feature",
      properties: {
        code,
        name: code,
        bbox: [0, 0, 10, 10],
        labelPoint: [5, 5],
      },
      geometry: {
        type: "MultiPolygon",
        coordinates: parts.map((ring) => [ring]),
      },
    };
  }

  function fc(features: RegionFeature[]): RegionsFeatureCollection {
    return { type: "FeatureCollection", features };
  }

  it("puts a single-part Polygon region entirely into `main`, contributing nothing to `islands`", () => {
    const solo = rectFeature("52130", [0, 0, 1, 1]);
    const { main, islands } = splitRegionIslands(fc([solo]));
    expect(main.features).toHaveLength(1);
    expect(main.features[0].properties.code).toBe("52130");
    expect(main.features[0].geometry.type).toBe("Polygon");
    expect(islands.features).toHaveLength(0);
  });

  it("picks the largest-area part as `main` (Polygon) and puts the rest in `islands`", () => {
    // mainland: 4x4=16, islet: 1x1=1 — mainland must win regardless of
    // input order.
    const mainland = square(0, 0, 4);
    const islet = square(6, 6, 1);
    const region = multiPolygonFeature("52130", [islet, mainland]); // islet listed FIRST
    const { main, islands } = splitRegionIslands(fc([region]));

    expect(main.features).toHaveLength(1);
    expect(main.features[0].geometry).toEqual({ type: "Polygon", coordinates: [mainland] });
    expect(main.features[0].properties.code).toBe("52130");

    expect(islands.features).toHaveLength(1);
    expect(islands.features[0].properties.code).toBe("52130");
    expect(islands.features[0].geometry).toEqual({ type: "Polygon", coordinates: [islet] });
  });

  it("bundles 2+ remaining parts into one MultiPolygon `islands` feature", () => {
    const mainland = square(0, 0, 5);
    const isletA = square(6, 6, 1);
    const isletB = square(8, 8, 0.5);
    const region = multiPolygonFeature("52130", [mainland, isletA, isletB]);
    const { main, islands } = splitRegionIslands(fc([region]));

    expect(main.features[0].geometry).toEqual({ type: "Polygon", coordinates: [mainland] });
    expect(islands.features).toHaveLength(1);
    expect(islands.features[0].geometry).toEqual({
      type: "MultiPolygon",
      coordinates: [[isletA], [isletB]],
    });
  });

  it("only regions that actually have extra parts contribute an `islands` feature", () => {
    const soloRegion = rectFeature("52110", [0, 0, 1, 1]); // Polygon, no islands
    const multiRegion = multiPolygonFeature("52130", [square(0, 0, 4), square(6, 6, 1)]);
    const { main, islands } = splitRegionIslands(fc([soloRegion, multiRegion]));

    expect(main.features).toHaveLength(2); // every region always contributes to `main`
    expect(islands.features).toHaveLength(1); // only 52130 has a leftover part
    expect(islands.features[0].properties.code).toBe("52130");
  });

  it("preserves the region's properties (code/name/bbox/labelPoint) on both main and island features", () => {
    const region = multiPolygonFeature("52130", [square(0, 0, 4), square(6, 6, 1)]);
    const { main, islands } = splitRegionIslands(fc([region]));
    expect(main.features[0].properties).toEqual(region.properties);
    expect(islands.features[0].properties).toEqual(region.properties);
  });

  it("compares areas per-region only (a huge part of one region never masks a genuinely-largest part of another)", () => {
    const small = multiPolygonFeature("52130", [square(0, 0, 1), square(20, 20, 0.5)]);
    const { main } = splitRegionIslands(fc([small]));
    // 52130's own largest part (1x1=1) wins for 52130, regardless of any
    // other region's absolute size.
    expect(main.features[0].geometry).toEqual({ type: "Polygon", coordinates: [square(0, 0, 1)] });
  });
});

describe("outlineOf", () => {
  const square = (x: number, y: number, side: number): RegionFeature => ({
    type: "Feature",
    properties: { code: "52110", name: "", bbox: [x, y, x + side, y + side], labelPoint: [x, y] },
    geometry: { type: "Polygon", coordinates: [[[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]]] },
  });

  it("walks around everything, straight across the bays, in short steps", () => {
    const outline = outlineOf([square(0, 0, 1), square(3, 3, 1)], 0.5);
    // The two squares leave the corners (4,0) and (0,4) empty, unlike their bounding box.
    expect(outline.some(([x, y]) => x > 3 && y < 1)).toBe(false);
    for (const corner of [[0, 0], [1, 0], [4, 3], [4, 4], [3, 4], [0, 1]]) expect(outline).toContainEqual(corner);
    outline.forEach(([x, y], i) => {
      const [nextX, nextY] = outline[(i + 1) % outline.length];
      expect(Math.hypot(nextX - x, nextY - y)).toBeLessThanOrEqual(0.5 + 1e-9);
    });
  });
});
