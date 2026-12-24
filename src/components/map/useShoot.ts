"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { WebMercatorViewport } from "@deck.gl/core";
import type { DeckGLRef } from "@deck.gl/react";

import type { WorldHandle } from "@/components/world/WorldCanvas";
import type { MapMarks } from "@/lib/legend";

/** One frame of the map. Its canvases hold it only until the callback returns. */
export interface MapFrame {
  /** When it was drawn, in milliseconds. */
  time: number;
  /** The map on the page. The canvases may have more pixels than this. */
  width: number;
  height: number;
  /** The land and its lights, under everything else; null on the plain map. */
  world: HTMLCanvasElement | null;
  map: HTMLCanvasElement;
  marks: MapMarks;
  /** Nothing is on its way any more: no light, no camera, no label. */
  still: boolean;
}

/** Asks the map to pose. It leaves out what other providers do not allow to be copied, and hands over its frames. */
export interface Shoot {
  /** Pixels for every pixel of the page; null keeps the map as sharp as it is on the screen. */
  ratio: number | null;
  onFrame: (frame: MapFrame) => void;
}

/** Hands over the frames while `shoot` is set. The result has to be called right after a frame has been drawn. */
export function useShoot({ shoot, deckRef, worldRef, marks, ready }: {
  shoot: Shoot | null;
  deckRef: RefObject<DeckGLRef | null>;
  /** Empty while the plain map is on screen. */
  worldRef: RefObject<WorldHandle | null>;
  marks: MapMarks;
  /** Everything that belongs on the map has been loaded. */
  ready: boolean;
}): () => void {
  const latest = useRef({ shoot, marks, ready });
  useLayoutEffect(() => { latest.current = { shoot, marks, ready }; });
  const drawnAt = useRef<CSSNumberish | null>(null);
  const camera = useRef("");

  // A map at rest draws nothing, so it has to be asked for every frame.
  useEffect(() => {
    if (!shoot) return;
    const draw = () => deckRef.current?.deck?.redraw("picture");
    let frame = 0, turn = 0;
    const ask = () => { frame = requestAnimationFrame(step); };
    const step = () => {
      // Not at once: a browser that is behind with its pictures puts them before everything else, and neither the next year nor the recorder would get a turn.
      turn = window.setTimeout(ask);
      if (drawnAt.current !== document.timeline.currentTime) draw();
    };
    ask();
    return () => {
      clearTimeout(turn);
      cancelAnimationFrame(frame);
      // Once more at the size of the screen.
      requestAnimationFrame(draw);
    };
  }, [shoot, deckRef]);

  return useCallback(() => {
    const { shoot, marks, ready } = latest.current;
    const deck = deckRef.current?.deck, viewport = deck?.getViewports()[0] as WebMercatorViewport | undefined, map = deck?.getCanvas();
    if (!shoot || !viewport || !map) return;
    drawnAt.current = document.timeline.currentTime;
    const { width, height, longitude, latitude, zoom } = viewport;
    const now = [width, height, longitude, latitude, zoom].join();
    const still = ready && !worldRef.current?.moving && now === camera.current;
    camera.current = now;
    shoot.onFrame({ time: performance.now(), width, height, world: worldRef.current?.canvas ?? null, map, marks, still });
  }, [deckRef, worldRef]);
}
