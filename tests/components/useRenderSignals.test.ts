import { WebMercatorViewport } from "@deck.gl/core";
import type { DeckGLRef } from "@deck.gl/react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useRenderSignals } from "@/components/map/useRenderSignals";

const viewport = new WebMercatorViewport({ width: 1600, height: 900, longitude: 127.14, latitude: 35.82, zoom: 15 });

function setUp(fontReady: boolean) {
  const map = document.createElement("div");
  const deckRef = { current: { deck: { getViewports: () => [viewport] } } as unknown as DeckGLRef };
  const { result, rerender } = renderHook((props: { fontReady: boolean }) => useRenderSignals({
    containerRef: { current: map }, deckRef, openingZoom: 15, selectRegion: () => {}, ...props,
  }), { initialProps: { fontReady } });
  return {
    rerender,
    says: (flag: string) => map.getAttribute(flag) === "true",
    // The first call is always later than 100 ms after the page opened, as in a browser.
    frame: () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 110)); result.current.onAfterRender(); }),
  };
}

describe("signs of what the map has drawn", () => {
  it("reports labels only for a frame that had both their font and the camera to place them for", async () => {
    const { frame, says } = setUp(true);
    await frame();
    expect([says("data-map-ready"), says("data-labels-ready")]).toEqual([true, false]);
    await frame();
    expect(says("data-labels-ready")).toBe(true);
  });

  it("waits for a font that comes later than the camera", async () => {
    const { frame, says, rerender } = setUp(false);
    await frame();
    await frame();
    expect(says("data-labels-ready")).toBe(false);
    rerender({ fontReady: true });
    await frame();
    expect(says("data-labels-ready")).toBe(true);
  });
});
