"use client";

import { useEffect } from "react";
// Listens for the worker from the moment the page opens.
import "@/lib/offline/state";

/** The map, its lights and the first look around come first. */
const SETTLE_MS = 5000;
const FONTS = "/_next/static/media/";

/** Not while developing. On this computer, other projects may later use the same address and would get this worker. */
const published = () =>
  process.env.NODE_ENV === "production" &&
  (process.env.NEXT_PUBLIC_E2E === "1" || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname));

const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

async function start() {
  await navigator.serviceWorker.register("/offline/sw.js", { scope: "/", updateViaCache: "none" });
  const { active } = await navigator.serviceWorker.ready;
  const urlsToCache = performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.includes(FONTS));
  active?.postMessage({ type: "CACHE_URLS", payload: { urlsToCache } });
}

async function stop() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return;
  await registration.unregister();
  for (const name of await caches.keys()) await caches.delete(name);
}

/** Has a service worker keep a copy of the app on this device, so that the map opens without a connection. */
export default function KeepOffline({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (!ready || !("serviceWorker" in navigator) || !published()) return;
    const off = process.env.NEXT_PUBLIC_OFFLINE === "off";
    if (!off && savesData()) return;
    // The map works without either, for example in a private window.
    const timer = setTimeout(() => void (off ? stop() : start()).catch(() => {}), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  return null;
}
