import { WebMercatorViewport } from "@deck.gl/core";
import { describe, expect, it } from "vitest";
import { cameraMatrices } from "@/components/world/cameraSync";
import { toCommon } from "@/lib/geo/mercator";

const ORIGIN = [436.5, 310.5] as const;
const PLACES = [[127.1088, 35.8202], [126.7368, 35.9677], [127.66, 36.007], [127.52, 35.647], [126.48, 35.44]] as const;

/** Where the scene draws a point, worked out in the 32-bit numbers a graphics chip has. */
function drawn(matrices: { projection: number[]; view: number[] }, point: number[], size: { width: number; height: number }) {
  const times = (m: number[], v: number[]) => [0, 1, 2, 3].map((row) => v.reduce((sum, value, column) => Math.fround(sum + Math.fround(m[column * 4 + row]) * Math.fround(value)), 0));
  const clip = times(matrices.projection, times(matrices.view, [...point, 1]));
  return { x: ((clip[0] / clip[3] + 1) / 2) * size.width, y: ((1 - clip[1] / clip[3]) / 2) * size.height, depth: clip[2] / clip[3] };
}

describe("cameraMatrices", () => {
  it("puts every point within a tenth of a pixel of where deck.gl draws it", () => {
    for (const [zoom, pitch] of [[7.6, 40], [8.8, 45], [11.3, 45], [13, 45], [16, 45], [17.9, 45], [9, 0]]) {
      for (const [longitude, latitude] of PLACES) {
        const viewport = new WebMercatorViewport({ width: 1440, height: 900, longitude, latitude, zoom, pitch });
        const matrices = cameraMatrices(viewport, ORIGIN, true);
        for (const [dx, dy] of [[0, 0], [0.3, 0.2], [-0.4, -0.3]]) {
          const reach = 2 ** (9 - zoom), lng = longitude + dx * reach, lat = latitude + dy * reach;
          const [x, y] = toCommon(lng, lat), here = drawn(matrices, [x - ORIGIN[0], y - ORIGIN[1], 0], viewport);
          const [px, py] = viewport.project([lng, lat]);
          expect(Math.hypot(here.x - px, here.y - py), `zoom ${zoom} pitch ${pitch}`).toBeLessThan(0.1);
        }
      }
    }
  });

  it("keeps ground, pillars and the land's edge inside the depth range of both graphics APIs", () => {
    const viewport = new WebMercatorViewport({ width: 1440, height: 900, longitude: 127.1, latitude: 35.75, zoom: 8.8, pitch: 45 });
    for (const [zeroToOne, nearest] of [[true, 0], [false, -1]] as const) {
      const matrices = cameraMatrices(viewport, ORIGIN, zeroToOne);
      for (const z of [-0.09, 0, 0.5]) for (const y of [-1, 0, 1]) {
        const { depth } = drawn(matrices, [0, y, z], viewport);
        expect(depth).toBeGreaterThan(nearest);
        expect(depth).toBeLessThan(1);
      }
    }
  });
});
