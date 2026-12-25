import type { DeckGLRef } from "@deck.gl/react";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useShoot, type Shoot } from "@/components/map/useShoot";

let frames: Map<number, FrameRequestCallback>, drawn: number;
beforeEach(() => {
  let last = 0;
  frames = new Map();
  drawn = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++last, callback); return last; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => { frames.delete(id); });
  Object.defineProperty(document, "timeline", { configurable: true, value: { currentTime: 0 } });
});
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(document, "timeline"); });

/** A browser that is behind with its pictures: it draws for as long as it is asked to, before it does anything else. */
function drawAll() {
  for (let i = 0; i < 100 && frames.size; i++) {
    const [[id, callback]] = frames;
    frames.delete(id);
    callback(0);
  }
}
const pose: Shoot = { ratio: null, onFrame() {} };
const start = (shoot: Shoot | null) => {
  const deckRef = { current: { deck: { redraw: () => { drawn++; } } } as unknown as DeckGLRef };
  return renderHook(({ shoot }) => useShoot({ shoot, deckRef, worldRef: { current: null }, marks: "points", ready: true }), { initialProps: { shoot } });
};
const othersHaveTheirTurn = () => new Promise((resolve) => setTimeout(resolve));

it("leaves other work its turn between two frames, or a slow device would never get to the next year", async () => {
  start(pose);
  drawAll();
  expect(drawn).toBe(1);
  await othersHaveTheirTurn();
  drawAll();
  expect(drawn).toBe(2);
});

it("draws once more when the picture is taken, and then rests", async () => {
  const { rerender } = start(pose);
  drawAll();
  rerender({ shoot: null });
  await othersHaveTheirTurn();
  drawAll();
  expect(drawn).toBe(2);
  await othersHaveTheirTurn();
  expect(frames.size).toBe(0);
});
