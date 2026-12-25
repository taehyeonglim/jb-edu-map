import { describe, expect, it } from "vitest";
import { Pace } from "@/components/world/pace";

/** Feeds frames that arrive `gap` ms apart. */
function frames(pace: Pace, count: number, gap: (i: number) => number, start = 0) {
  let now = start;
  for (let i = 0; i < count; i++) pace.frame((now += gap(i)));
  return now;
}

describe("Pace", () => {
  it("starts with the screen's own resolution, within the limit", () => {
    expect(new Pace(3, 2).ratio).toBe(2);
    expect(new Pace(1, 2).ratio).toBe(1);
    expect(new Pace(2.6, 1.5).ratio).toBe(1.5);
  });

  it("keeps the resolution on a fast device, even when a few frames are late", () => {
    const pace = new Pace(2, 2);
    frames(pace, 200, (i) => (i % 5 === 0 ? 90 : 16.7));
    expect(pace.ratio).toBe(2);
  });

  it("steps down once most frames are late, and again if that was not enough", () => {
    const pace = new Pace(2, 2);
    let now = frames(pace, 30, () => 40);
    expect(pace.ratio).toBe(1.5);
    now = frames(pace, 30, () => 40, now);
    expect(pace.ratio).toBe(1);
    frames(pace, 90, () => 40, now);
    expect(pace.ratio).toBe(0.75);
  });

  it("never steps back up, which would make the picture flicker", () => {
    const pace = new Pace(2, 2);
    const now = frames(pace, 30, () => 40);
    frames(pace, 300, () => 8, now);
    expect(pace.ratio).toBe(1.5);
  });

  it("does not take a pause between two animations for a slow frame", () => {
    const pace = new Pace(2, 2);
    let now = 0;
    for (let i = 0; i < 60; i++) { pace.pause(); now += 5000; pace.frame(now); pace.frame((now += 16)); }
    expect(pace.ratio).toBe(2);
  });
});
