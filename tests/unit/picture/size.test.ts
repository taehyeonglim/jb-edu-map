import { describe, expect, it } from "vitest";

import { filmSize, stillRatio } from "@/lib/picture/size";

describe("how large a picture is", () => {
  it("is sharp on every screen, but never larger than a 4K one", () => {
    expect(stillRatio(1440, 900)).toBe(2);
    expect(stillRatio(1920, 1080)).toBe(2);
    expect(stillRatio(390, 844)).toBe(3);
    for (const [width, height] of [[1440, 900], [2560, 1300], [3840, 2160], [768, 1024], [5120, 1440]]) {
      const ratio = stillRatio(width, height);
      expect(ratio).toBeGreaterThanOrEqual(1);
      if (ratio > 1) expect(width * height * ratio ** 2).toBeLessThanOrEqual(3840 * 2160 * 1.001);
    }
  });

  it("gives a film even sides, at most 1920 long, in the shape of the map", () => {
    expect(filmSize(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(filmSize(1440, 900)).toEqual({ width: 1920, height: 1200 });
    expect(filmSize(390, 844)).toEqual({ width: 780, height: 1688 });
    for (const [width, height] of [[1455, 733], [2560, 1299], [393, 851], [321, 569]]) {
      const film = filmSize(width, height);
      expect([film.width % 2, film.height % 2]).toEqual([0, 0]);
      expect(Math.max(film.width, film.height)).toBeLessThanOrEqual(1920);
      expect(Math.abs(film.width / film.height - width / height)).toBeLessThan(0.01);
    }
  });
});
