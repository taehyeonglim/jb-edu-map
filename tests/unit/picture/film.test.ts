import { describe, expect, it } from "vitest";

import { CHANGE_MS } from "@/components/world/scale";
import { filmPlan, filmType } from "@/lib/picture/film";

describe("a film of the years", () => {
  it("shows every survey long enough to read it, and the last one longest", () => {
    const { cues, ms } = filmPlan([2022, 2023, 2024, 2025, 2026]);
    expect(cues.map((cue) => cue.year)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(cues[0].at).toBe(0);
    const stays = cues.map((cue, i) => (cues[i + 1]?.at ?? ms) - cue.at);
    // The lights move first; what stands still after that can be read.
    stays.slice(1).forEach((stay) => expect(stay - CHANGE_MS).toBeGreaterThanOrEqual(700));
    expect(Math.max(...stays)).toBe(stays[4]);
    expect(ms).toBeLessThanOrEqual(14_000);
  });

  it("prefers the format that slides and messengers open", () => {
    const only = (...types: string[]) => filmType((type) => types.some((one) => type.startsWith(one)));
    expect(only("video/mp4", "video/webm")).toMatchObject({ name: "MP4", extension: "mp4", mimeType: expect.stringContaining("avc1") });
    expect(only("video/webm")).toMatchObject({ name: "WebM", extension: "webm" });
    // MP4 without H.264 inside would open almost nowhere.
    expect(only("video/mp4;codecs=vp09", "video/webm")).toMatchObject({ name: "WebM" });
    expect(only()).toBeNull();
  });
});
