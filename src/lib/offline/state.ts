import { useSyncExternalStore } from "react";

import { FROM_COPY } from "./message";

let reconnects = 0;
let fromCopy = false;
const watchers = new Set<() => void>();
// Listens from the start: the data may arrive before anything on the screen asks where they are from.
if (typeof window !== "undefined") {
  window.addEventListener("online", () => { reconnects++; });
  navigator.serviceWorker?.addEventListener("message", ({ data }) => {
    if (data !== FROM_COPY) return;
    fromCopy = true;
    watchers.forEach((notify) => notify());
  });
}

const watchConnection = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => { window.removeEventListener("online", notify); window.removeEventListener("offline", notify); };
};
export const useOnline = () => useSyncExternalStore(watchConnection, () => navigator.onLine, () => true);
/** How often the connection has come back. What could not be loaded without it has to be asked for again. */
export const useReconnects = () => useSyncExternalStore(watchConnection, () => reconnects, () => 0);

const watchSource = (notify: () => void) => { watchers.add(notify); return () => void watchers.delete(notify); };
/** Whether the page shows data that the worker has kept, since the network gave none. */
export const useFromCopy = () => useSyncExternalStore(watchSource, () => fromCopy, () => false);
