"use client";

import { useCallback, useEffect, useState } from "react";
import { preload } from "react-dom";
import type { WorldAssets } from "./assets";
import { worldChoice } from "./capability";
import { ARRIVE_MS } from "./scale";

let loading: Promise<WorldAssets> | null = null;
/** The land, fetched once per page. */
function loadAssets(): Promise<WorldAssets> {
  loading ??= fetch("/world/world.json").then((response) => {
    if (!response.ok) throw new Error(`world.json: HTTP ${response.status}`);
    return response.json() as Promise<WorldAssets>;
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/**
 * Whether the raised view is drawn as the city of lights, and what is known of
 * it so far. Anything that goes wrong ends in `on: false`, which is the map as
 * it looks without a graphics chip.
 */
export function useWorld(wanted: boolean, reduceMotion: boolean) {
  const [choice] = useState(worldChoice);
  const [failed, setFailed] = useState(false);
  const [assets, setAssets] = useState<WorldAssets | null>(null);
  const [backend, setBackend] = useState<string | null>(null);
  const [landed, setLanded] = useState(false);
  const able = choice !== "off" && !failed;
  const on = wanted && able;
  const onFail = useCallback(() => { setFailed(true); setBackend(null); }, []);
  useEffect(() => {
    if (!on) return;
    let dropped = false;
    // The scene itself asks for these only once its code is here.
    for (const url of ["/world/relief.webp", "/world/edges.jpg"]) preload(url, { as: "image", crossOrigin: "anonymous" });
    loadAssets().then((next) => { if (!dropped) setAssets(next); }, (error: unknown) => {
      if (dropped) return;
      console.warn("city scene unavailable", error);
      onFail();
    });
    return () => { dropped = true; };
  }, [on, onFail]);
  useEffect(() => {
    if (!backend) return;
    const timer = setTimeout(() => setLanded(true), reduceMotion ? 0 : ARRIVE_MS);
    return () => { clearTimeout(timer); setLanded(false); };
  }, [backend, reduceMotion]);
  return { on, /** Whether the raised view would be drawn like this, also while the flat one is on screen. */ able, webglOnly: choice === "webgl", assets, /** Set once the scene has replaced the plain map. */ backend: on ? backend : null, /** Set once its lights have come down. */ landed: on && landed, onReady: setBackend, onFail };
}
