import { WebMercatorViewport } from "@deck.gl/core";
import { describe, expect, it } from "vitest";
import { pillarAt, pillarOnScreen, pillarPixels, STREET_TO, wantsFineLand } from "@/components/world/scale";

const viewport = new WebMercatorViewport({ width: 1200, height: 800, longitude: 127.1, latitude: 35.8, zoom: 9.5, pitch: 45 });
const middle = { id: "middle", lng: 127.1, lat: 35.8, share: 0.5 };
const at = (...schools: (typeof middle)[]) => (x: number, y: number) => pillarAt(viewport, schools, (school) => school.share, x, y, 9)?.id ?? null;

describe("pillarOnScreen", () => {
  it("has the length the scene draws, shortened by the tilt", () => {
    const { foot, top } = pillarOnScreen(viewport, middle, 1);
    expect(top[0]).toBeCloseTo(foot[0], 3);
    expect((foot[1] - top[1]) / (pillarPixels(9.5) * Math.SQRT1_2)).toBeCloseTo(1, 0);
  });

  it("keeps heights in proportion", () => {
    const length = (share: number) => { const { foot, top } = pillarOnScreen(viewport, middle, share); return foot[1] - top[1]; };
    expect(length(0)).toBeCloseTo(0, 6);
    expect(length(0.1) / length(0.05)).toBeCloseTo(2, 1);
  });

  it("is shorter on the low screen of a phone on its side, and no longer on a high one", () => {
    const share = (height: number) => {
      const { foot, top } = pillarOnScreen(new WebMercatorViewport({ width: 844, height, longitude: 127.1, latitude: 35.8, zoom: 9.5, pitch: 45 }), middle, 1);
      return (foot[1] - top[1]) / height;
    };
    expect(share(390)).toBeCloseTo(share(600), 1);
    expect(pillarPixels(9.5, 844)).toBe(pillarPixels(9.5));
    expect(pillarPixels(9.5, 1080)).toBe(pillarPixels(9.5));
  });
});

describe("wantsFineLand", () => {
  it.each([["a phone", 6.93], ["a laptop", 8.81], ["a large screen", 9.34]])("leaves the opening view of %s with the small picture", (_, zoom) => {
    expect(wantsFineLand(zoom, true)).toBe(false);
  });

  it.each([["무주군", 10.23], ["전주시", 10.93]])("asks for the finer one where %s fills the screen", (_, zoom) => {
    expect(wantsFineLand(zoom, true)).toBe(true);
  });

  it("does not ask once the road map covers the land, but does where there is no road map", () => {
    expect(wantsFineLand(STREET_TO, true)).toBe(false);
    expect(wantsFineLand(STREET_TO + 3, true)).toBe(false);
    expect(wantsFineLand(STREET_TO + 3, false)).toBe(true);
  });
});

describe("pillarAt", () => {
  const { foot, top } = pillarOnScreen(viewport, middle, middle.share);

  it("finds a school anywhere along its pillar, and nothing beside it", () => {
    const find = at(middle);
    expect(find(foot[0], foot[1])).toBe("middle");
    expect(find(foot[0] + 8, (foot[1] + top[1]) / 2)).toBe("middle");
    expect(find(top[0], top[1])).toBe("middle");
    expect(find(foot[0] + 25, (foot[1] + top[1]) / 2)).toBeNull();
    expect(find(top[0], top[1] - 25)).toBeNull();
  });

  it("takes the pillar in front where two cover each other", () => {
    const south = { ...middle, id: "south", lat: 35.78, share: 0.9 };
    expect(at(middle, south)(foot[0], foot[1] - 20)).toBe("south");
    expect(at(south, middle)(foot[0], foot[1] - 20)).toBe("south");
  });

  it("takes the nearer of two that stand side by side", () => {
    const [lng] = viewport.unproject([foot[0] + 14, foot[1]]);
    const east = { ...middle, id: "east", lng };
    expect(at(middle, east)(foot[0] + 3, foot[1] - 5)).toBe("middle");
    expect(at(middle, east)(foot[0] + 11, foot[1] - 5)).toBe("east");
  });

  it("finds both of two schools that share one point: the lower along its own height, the higher above it", () => {
    const low = { ...middle, id: "low", share: 0.2 }, high = { ...middle, id: "high", share: 0.6 };
    const topOf = ({ share }: typeof middle) => pillarOnScreen(viewport, middle, share).top[1];
    const onLow = (foot[1] + topOf(low)) / 2, above = (topOf(low) + topOf(high)) / 2;
    for (const find of [at(low, high), at(high, low)]) for (const beside of [-7, -5, 0, 5, 7]) {
      expect(find(foot[0] + beside, onLow), `${beside} px beside the foot`).toBe("low");
      expect(find(foot[0] + beside, above), `${beside} px beside the upper half`).toBe("high");
    }
  });

  it("finds a school without a pillar at its dot", () => {
    expect(at({ ...middle, share: 0 })(foot[0] + 5, foot[1])).toBe("middle");
  });
});
