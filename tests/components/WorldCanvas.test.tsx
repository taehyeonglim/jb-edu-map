import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { WorldAssets } from "@/components/world/assets";
import type { MapViewport } from "@/components/world/cameraSync";
import WorldCanvas from "@/components/world/WorldCanvas";
import type { WorldView } from "@/components/world/world";

// The scene itself needs a graphics chip.
vi.mock("@/components/world/world", () => ({
  loadWorld: () => Promise.resolve({
    backend: "webgl2", show: () => 3, render: () => false, resize() {}, begin() {}, dispose() {}, settled: () => Promise.resolve(), refine: () => Promise.resolve(),
  }),
}));
beforeEach(() => vi.stubGlobal("requestAnimationFrame", () => 0));
beforeEach(() => { Object.defineProperty(document, "timeline", { configurable: true, value: { currentTime: 0 } }); });
afterEach(() => vi.unstubAllGlobals());

it("says when the scene is there, and when it is gone again", async () => {
  const onReady = vi.fn(), onFail = vi.fn();
  const { unmount } = render(
    <WorldCanvas
      ref={null} assets={{} as WorldAssets} view={{} as WorldView} webglOnly mobile={false} reduceMotion roads posing={null}
      viewport={() => ({ width: 800, height: 600, zoom: 8.6 }) as MapViewport} redraw={() => {}} onReady={onReady} onFail={onFail}
    />,
  );
  await waitFor(() => expect(onReady.mock.calls).toEqual([["webgl2"]]));
  // 평면 보기, or a phone that was turned: until the next scene is there, the map must not count on this one.
  unmount();
  expect(onReady.mock.calls).toEqual([["webgl2"], [null]]);
  expect(onFail).not.toHaveBeenCalled();
});
