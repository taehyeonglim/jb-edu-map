import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ARRIVE_MS } from "@/components/world/scale";
import { useWorld } from "@/components/world/useWorld";

// Whether this browser could draw the lights is asked elsewhere.
vi.mock("@/components/world/capability", () => ({ worldChoice: () => "auto" }));
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("fetch", async () => new Response("{}")); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("knows when the lights have come down, every time they do", () => {
  const { result } = renderHook(() => useWorld(true, false));
  const says = () => [result.current.backend, result.current.landed];
  expect(says()).toEqual([null, false]);
  for (let time = 0; time < 2; time++) {
    act(() => result.current.onReady("webgl2"));
    expect(says()).toEqual(["webgl2", false]);
    act(() => vi.advanceTimersByTime(ARRIVE_MS));
    expect(says()).toEqual(["webgl2", true]);
    // 평면 보기, or a phone that was turned.
    act(() => result.current.onReady(null));
    expect(says()).toEqual([null, false]);
  }
});

it("does not wait for lights that are simply there", () => {
  const { result } = renderHook(() => useWorld(true, true));
  act(() => result.current.onReady("webgl2"));
  act(() => vi.advanceTimersByTime(0));
  expect(result.current.landed).toBe(true);
});
