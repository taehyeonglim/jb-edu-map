import { act, renderHook } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_VWORLD_KEY", "key");
  localStorage.clear();
});

async function settings() {
  const { useMapSettings } = await import("@/components/map/useMapSettings");
  const { result } = renderHook(
    () => useMapSettings({ scene: "city", setScene() {}, sceneChoice: true, regionMetric: false }),
    { wrapper: NuqsTestingAdapter },
  );
  const tile = {} as never;
  return {
    now: () => result.current,
    fail: () => act(() => { result.current.basemapLayer!.props.onTileError(new Error("Failed to fetch"), tile); }),
    load: () => act(() => { result.current.basemapLayer!.props.onTileLoad(tile); }),
  };
}

describe("useMapSettings", () => {
  it("counts on the road map until not a single tile can be had", async () => {
    const { now, fail, load } = await settings();
    expect(now().roads).toBe(true);
    fail();
    expect(now().roads).toBe(false);
    load();
    expect(now().roads).toBe(true);
    // The others are still there.
    fail();
    expect(now().roads).toBe(true);
  });

  it("names the two views as the finder does", async () => {
    const { now } = await settings();
    const views = now().items.find((item) => item.id === "scene")!;
    expect(views.kind === "segmented" && views.options.map(({ label }) => label)).toEqual(["입체 지도", "평면 지도"]);
  });

  it("does not count on it when it is switched off", async () => {
    const { now } = await settings();
    const basemap = now().items.find((item) => item.id === "basemap")!;
    act(() => { if (basemap.kind === "segmented") basemap.onChange("off"); });
    expect(now().roads).toBe(false);
  });
});
