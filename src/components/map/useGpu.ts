"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { Device } from "@luma.gl/core";

import { supportsDensity, syncInitialViewport } from "./layers/metricLayers";

/** What the graphics device can do, and whether it is still there. */
export function useGpu(containerRef: RefObject<HTMLElement | null>) {
  /** null until the device exists and has answered. */
  const [heatmapSupported, setHeatmapSupported] = useState<boolean | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Not every deck.gl version reports a lost context through onError. The event
  // does not bubble and the canvas is created later, hence the capture on its parent.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onLost = (event: Event) => {
      if ((event.target as Element).id !== "deckgl-overlay") return;
      event.preventDefault();
      setContextLost(true);
    };
    container.addEventListener("webglcontextlost", onLost, true);
    return () => container.removeEventListener("webglcontextlost", onLost, true);
  }, [containerRef]);

  const onError = useCallback((error: Error) => {
    if (error.message.toLowerCase().includes("context")) setContextLost(true);
    else console.error(error);
  }, []);

  const onDeviceInitialized = useCallback((device: Device) => {
    syncInitialViewport(device);
    setHeatmapSupported(supportsDensity(device));
  }, []);

  return { heatmapSupported, contextLost, onError, onDeviceInitialized };
}
