"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { WebMercatorViewport } from "@deck.gl/core";
import type { DeckGLRef } from "@deck.gl/react";

import { openE2eBridge } from "./e2eBridge";

/** How often the zoom and the label positions may update while the map moves. */
const THROTTLE_MS = 100;

/**
 * What the rest of the app learns from the map's own frames: the camera the
 * labels are placed for, the zoom, and two flags on the map element.
 *
 * `data-map-ready` marks the first frame. `data-labels-ready` marks the first
 * frame drawn with labels, which need both their font and the camera. deck.gl
 * builds their glyph atlas synchronously, blocking the page for seconds on a
 * slow machine, so tests wait for this before they touch the map.
 */
export function useRenderSignals({ containerRef, deckRef, fontReady, openingZoom, selectRegion }: {
  containerRef: RefObject<HTMLDivElement | null>;
  deckRef: RefObject<DeckGLRef | null>;
  fontReady: boolean;
  /** The zoom the map is about to open with. The legend depends on it, and the camera is fitted around the legend. */
  openingZoom: number;
  selectRegion: (code: string) => void;
}) {
  const [labelViewport, setLabelViewport] = useState<WebMercatorViewport | null>(null);
  const [zoom, setZoom] = useState(openingZoom);
  const lastZoomTime = useRef(0);
  const lastViewport = useRef("");
  const lastViewportTime = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapReady = useRef(false);
  const labelsReady = useRef(false);

  // Layout effects: <DeckGL> hands its layers over in one too, so the first
  // frame with labels always finds these up to date. A passive effect may not.
  const labelsGiven = useRef(false);
  const selectRegionRef = useRef(selectRegion);
  useLayoutEffect(() => { labelsGiven.current = fontReady && labelViewport !== null; }, [fontReady, labelViewport]);
  useLayoutEffect(() => { selectRegionRef.current = selectRegion; }, [selectRegion]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  /** Notes the zoom of a view change. deck.gl may call this while it renders, so the update waits a microtask. */
  const noteZoom = useCallback((next: number) => {
    const now = Date.now();
    if (now - lastZoomTime.current < THROTTLE_MS) return;
    lastZoomTime.current = now;
    queueMicrotask(() => setZoom(next));
  }, []);

  const onAfterRender = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const deck = deckRef.current?.deck;
    const viewport = deck?.getViewports()[0] as WebMercatorViewport | undefined;
    if (viewport) {
      const { width, height, longitude, latitude, zoom, pitch } = viewport;
      const key = [width, height, longitude, latitude, zoom, pitch].join(",");
      if (key !== lastViewport.current && performance.now() - lastViewportTime.current >= THROTTLE_MS) {
        lastViewportTime.current = performance.now();
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        lastViewport.current = key;
        queueMicrotask(() => {
          setLabelViewport(viewport);
          setZoom(zoom);
        });
      } else if (key !== lastViewport.current && !timer.current) {
        timer.current = setTimeout(() => {
          timer.current = null;
          deckRef.current?.deck?.redraw("label placement update");
        }, THROTTLE_MS);
      }
    }
    if (!mapReady.current) {
      mapReady.current = true;
      container.setAttribute("data-map-ready", "true");
      if (deck) openE2eBridge(deck, (code) => selectRegionRef.current(code));
    }
    if (labelsGiven.current && !labelsReady.current) {
      labelsReady.current = true;
      container.setAttribute("data-labels-ready", "true");
    }
  }, [containerRef, deckRef]);

  return { labelViewport, zoom, noteZoom, onAfterRender };
}
