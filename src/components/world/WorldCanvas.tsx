"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { STREET_FROM } from "./scale";
import type { MapViewport, World, WorldSchool } from "./world";

export interface WorldHandle { draw(viewport: MapViewport): void }

const FADE_MS = 700, ARRIVAL_MS = 3200;

export default function WorldCanvas({ ref, schools, mobile, reduceMotion, roads, viewport, onReady }: {
  ref: Ref<WorldHandle>;
  schools: readonly WorldSchool[];
  mobile: boolean;
  reduceMotion: boolean;
  /** Whether a road map takes over from the land when zoomed in. */
  roads: boolean;
  viewport: () => MapViewport | undefined;
  onReady: (backend: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const roadsRef = useRef(roads);
  const drawRef = useRef<WorldHandle["draw"] | null>(null);
  useImperativeHandle(ref, () => ({ draw: (view) => drawRef.current?.(view) }), []);
  const [shown, setShown] = useState(false);
  useEffect(() => { roadsRef.current = roads; }, [roads]);
  useEffect(() => {
    let dropped = false, world: World | null = null, frame = 0, timer = 0, arrival = reduceMotion ? 1 : 0, size = "";
    const element = canvas.current!;
    const draw = (view: MapViewport) => {
      if (!world) return;
      // Under the map while it carries the land; laid over it as pure light once the road map comes in.
      const over = roadsRef.current && view.zoom >= STREET_FROM;
      element.style.zIndex = over ? "1" : "";
      element.style.mixBlendMode = over ? "screen" : "";
      const ratio = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2), next = `${view.width}x${view.height}@${ratio}`;
      if (next !== size) { size = next; world.resize(view.width, view.height, ratio); }
      world.render(view, arrival, roadsRef.current);
    };
    const drawNow = () => { const view = viewport(); if (view) draw(view); };
    void (async () => {
      const { loadWorld } = await import("./world");
      const made = await loadWorld({ canvas: element, schools, compact: mobile, forceWebGL: new URLSearchParams(window.location.search).get("world") === "gl" });
      if (dropped) { made.dispose(); return; }
      world = made;
      // The first frame compiles every shader. Keep it hidden, or the lights would land unseen.
      drawNow();
      await made.settled();
      if (dropped) return;
      drawRef.current = draw;
      const start = performance.now();
      const step = (now: number) => {
        arrival = reduceMotion ? 1 : Math.min(1, Math.max(0, now - start) / ARRIVAL_MS);
        drawNow();
        if (arrival < 1) frame = requestAnimationFrame(step);
      };
      step(start);
      setShown(true);
      timer = window.setTimeout(() => onReady(made.backend), reduceMotion ? 0 : FADE_MS);
    })().catch((error: unknown) => console.warn("world scene unavailable", error));
    return () => { dropped = true; cancelAnimationFrame(frame); clearTimeout(timer); drawRef.current = null; world?.dispose(); };
  }, [schools, mobile, reduceMotion, viewport, onReady]);
  const fade = { opacity: shown ? 1 : 0, transitionDuration: `${reduceMotion ? 0 : FADE_MS}ms` };
  return (
    <>
      {/* "screen" over black is the light itself, so nothing changes at the moment the canvas moves up. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black transition-opacity" style={fade} />
      <canvas ref={canvas} id="world-canvas" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full transition-opacity" style={fade} />
    </>
  );
}
