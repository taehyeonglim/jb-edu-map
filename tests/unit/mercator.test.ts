import { WebMercatorViewport } from "@deck.gl/core";
import { describe, expect, it } from "vitest";
import { toCommon } from "@/lib/geo/mercator";

describe("toCommon", () => {
  it("puts a place exactly where deck.gl puts it", () => {
    const viewport = new WebMercatorViewport({ width: 800, height: 600, longitude: 127.1, latitude: 35.8, zoom: 9 });
    for (const [lng, lat] of [[127.1088, 35.8202], [125.96651, 35.2992], [127.91147, 36.15642], [0, 0]]) {
      const [x, y] = viewport.projectPosition([lng, lat]);
      expect(toCommon(lng, lat)[0]).toBeCloseTo(x, 9);
      expect(toCommon(lng, lat)[1]).toBeCloseTo(y, 9);
    }
  });
});
