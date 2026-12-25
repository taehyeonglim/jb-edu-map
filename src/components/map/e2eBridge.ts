// e2e-only bridge (see e2e/select-region.spec.ts): written only when
// NEXT_PUBLIC_E2E=1, a build-time-inlined env var, never in normal use.
//
// `events`: recent click attempts, so a failing canvas test can say why a
// click selected nothing (never picked at all, or picked and then lost).
//
// `selectRegion`: runs the same selection path as a click. On some Linux +
// SwiftShader page sessions deck.gl's gesture recognizer never reports a
// synthetic click; the test then still covers everything behind the gesture.
import type { Deck } from "@deck.gl/core";

interface JbmapEvent {
  /** "region-click": a 시군 was hit. "deck-click": any click on the map, hit or miss (`picked` tells which). */
  type: "region-click" | "deck-click";
  code?: string;
  picked: boolean;
  t: number;
}

declare global {
  interface Window {
    __jbmap?: {
      deck: Deck;
      events?: JbmapEvent[];
      selectRegion?: (code: string) => void;
    };
  }
}

const E2E = process.env.NEXT_PUBLIC_E2E === "1";

export function openE2eBridge(deck: Deck, selectRegion: (code: string) => void) {
  if (!E2E) return;
  // Deferred: this runs from page.evaluate(), and selecting updates the address synchronously.
  window.__jbmap = { deck, events: [], selectRegion: (code) => queueMicrotask(() => selectRegion(code)) };
}

export function recordE2eEvent(event: Omit<JbmapEvent, "t">) {
  if (!E2E || typeof window === "undefined" || !window.__jbmap) return;
  (window.__jbmap.events ??= []).push({ ...event, t: performance.now() });
}
