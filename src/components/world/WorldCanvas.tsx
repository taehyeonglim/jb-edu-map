"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { savesData } from "@/lib/savesData";
import type { WorldAssets } from "./assets";
import type { MapViewport } from "./cameraSync";
import { Pace } from "./pace";
import { STREET_FROM, wantsFineLand } from "./scale";
import type { World, WorldView } from "./world";

export interface WorldHandle {
  /** Draws the scene for the frame deck.gl is about to draw, so that both always show the same camera. */
  draw(viewport: MapViewport): void;
  /** Something has still to arrive: the scene itself, or a light. */
  readonly moving: boolean;
  readonly canvas: HTMLCanvasElement | null;
}

const FADE_MS = 600;
/** How long the map has to stand still before more is fetched for what it shows. */
const REST_MS = 300;

/**
 * The canvas under the map. It has no loop of its own: deck.gl's frames draw
 * it, and only while something is on its way does it ask deck.gl for more of
 * them. When nothing moves, nothing is drawn.
 */
export default function WorldCanvas(props: {
  ref: Ref<WorldHandle>;
  assets: WorldAssets;
  /** What to show. A new object starts a change. */
  view: WorldView;
  webglOnly: boolean;
  mobile: boolean;
  reduceMotion: boolean;
  /** Whether a road map takes over from the land when zoomed in. */
  roads: boolean;
  /** Set while a picture is taken: pixels for every pixel of the page, or null for as many as the screen has. */
  posing: { ratio: number | null } | null;
  viewport: () => MapViewport | undefined;
  /** Makes deck.gl draw a frame now. */
  redraw: () => void;
  /** The scene is on screen, or, with null, no longer. */
  onReady: (backend: World["backend"] | null) => void;
  /** The scene cannot be drawn, now or any more. */
  onFail: () => void;
}) {
  const { ref, view, reduceMotion } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const paint = useRef<WorldHandle["draw"] | null>(null);
  const moving = useRef(true);
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });
  useImperativeHandle(ref, () => ({
    draw: (viewport) => paint.current?.(viewport),
    get moving() { return moving.current; },
    get canvas() { return canvas.current; },
  }), []);
  const [shown, setShown] = useState(false);

  // Once per canvas: the parent gives it a new key when it has to be built differently.
  useEffect(() => {
    const element = canvas.current!, { assets, webglOnly, mobile } = latest.current;
    const pace = new Pace(window.devicePixelRatio, mobile ? 1.5 : 2);
    let dropped = false, made: World | null = null, timer = 0, frame = 0, size = "";
    let refined = savesData(), rest = 0;
    let drawnAt: CSSNumberish | null = null;
    /** Fetches the finer picture of the land, once, for who looks closer. Without it the land stays as it is. */
    const refine = () => {
      const { posing, roads } = latest.current, viewport = latest.current.viewport();
      if (refined || posing || !viewport || !wantsFineLand(viewport.zoom, roads)) return;
      refined = true;
      made!.refine().then(() => {
        if (dropped) return;
        element.dataset.land = "fine";
        latest.current.redraw();
      }, () => {});
    };
    const draw = (viewport: MapViewport) => {
      if (!made) return;
      const { roads, posing } = latest.current, over = roads && viewport.zoom >= STREET_FROM, ratio = posing?.ratio ?? pace.ratio;
      // Under the map while it carries the land; laid over it as pure light once the road map comes in.
      element.style.zIndex = over ? "1" : "";
      element.style.mixBlendMode = over ? "screen" : "";
      const next = `${viewport.width}x${viewport.height}@${ratio}`;
      if (next !== size) { size = next; made.resize(viewport.width, viewport.height, ratio); }
      drawnAt = document.timeline.currentTime;
      const going = made.render(viewport, performance.now(), roads);
      moving.current = going || !paint.current;
      if (going && !frame) frame = requestAnimationFrame(step);
      clearTimeout(rest);
      if (!refined) rest = window.setTimeout(refine, REST_MS);
    };
    const step = (now: number) => {
      frame = 0;
      // Taking a picture costs time of its own, which says nothing about the device.
      if (latest.current.posing) pace.pause();
      else pace.frame(now);
      // A moving camera has drawn this frame already.
      if (drawnAt !== document.timeline.currentTime) latest.current.redraw();
      if (!moving.current) pace.pause();
      else if (!frame) frame = requestAnimationFrame(step);
    };
    void (async () => {
      const { loadWorld } = await import("./world");
      if (dropped) return;
      const next = await loadWorld({ canvas: element, assets, forceWebGL: webglOnly, compact: mobile, onLost: () => latest.current.onFail() });
      if (dropped) return next.dispose();
      made = next;
      const first = latest.current.view;
      let lights = made.show(first, performance.now(), latest.current.reduceMotion);
      // The first frame compiles every shader. Keep it hidden, or the lights would land unseen.
      const viewport = latest.current.viewport();
      if (viewport) draw(viewport);
      await made.settled();
      if (dropped) return;
      if (latest.current.view !== first) lights = made.show(latest.current.view, performance.now(), latest.current.reduceMotion);
      element.dataset.lights = String(lights);
      element.dataset.land = "coarse";
      world.current = made;
      paint.current = draw;
      made.begin(performance.now());
      latest.current.redraw();
      setShown(true);
      timer = window.setTimeout(() => latest.current.onReady(next.backend), latest.current.reduceMotion ? 0 : FADE_MS);
    })().catch((error: unknown) => {
      if (dropped) return;
      console.warn("city scene unavailable", error);
      latest.current.onFail();
    });
    return () => {
      dropped = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(rest);
      world.current = paint.current = null;
      made?.dispose();
      latest.current.onReady(null);
    };
  }, []);

  useEffect(() => {
    if (!world.current) return;
    canvas.current!.dataset.lights = String(world.current.show(view, performance.now(), latest.current.reduceMotion));
    latest.current.redraw();
  }, [view]);

  const fade = { opacity: shown ? 1 : 0, transitionDuration: `${reduceMotion ? 0 : FADE_MS}ms` };
  return (
    <>
      {/* "screen" over black is the light itself, so nothing changes at the moment the canvas moves up. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black transition-opacity" style={fade} />
      <canvas ref={canvas} id="world-canvas" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full transition-opacity" style={fade} />
    </>
  );
}
