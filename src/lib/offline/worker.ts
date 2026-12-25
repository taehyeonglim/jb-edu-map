/// <reference lib="webworker" />
/**
 * The service worker. It keeps one whole copy of the app: the page, its
 * scripts and all the data of the same deployment, so that they fit together.
 * Nothing from another server is kept. VWorld does not allow it for its tiles.
 */
import { CacheFirst, ExpirationPlugin, Serwist, type PrecacheEntry } from "serwist";

import { answer } from "./answer";
import { isFont } from "./files";
import { FROM_COPY } from "./message";

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST?: (PrecacheEntry | string)[] };

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // Vercel can add the deployment to the address of a script.
  precacheOptions: { ignoreURLParametersMatching: [/^dpl$/] },
  // A new worker waits until no page of the old deployment is open: such a page may still need the old scripts.
  skipWaiting: false,
  // The first one starts at once.
  clientsClaim: true,
  // When a page that was asked for in advance does not come, Firefox shows its own error page and never the copy.
  navigationPreload: false,
  runtimeCaching: [{
    // Only the parts of the font that have been shown. All of them would be more than the rest together.
    matcher: ({ url, sameOrigin }) => sameOrigin && isFont(url.pathname),
    handler: new CacheFirst({ cacheName: "fonts", plugins: [new ExpirationPlugin({ maxEntries: 160, maxAgeSeconds: 90 * 24 * 60 * 60, maxAgeFrom: "last-used" })] }),
  }],
});

const told = new Set<string>();
/** Lets the page say where its data are from. */
async function tell(id: string) {
  if (!id || told.has(id)) return;
  told.add(id);
  (await self.clients.get(id))?.postMessage(FROM_COPY);
}

self.addEventListener("fetch", (event) => {
  const { request } = event, { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  if (request.mode !== "navigate" && !/^\/(data|world)\//.test(pathname)) return;
  // The scripts are left to Serwist: their names change with their content, so the copy is as good as the original.
  event.stopImmediatePropagation();
  event.respondWith(answer(request, {
    ask: () => fetch(request),
    kept: async (path) => {
      const copy = await serwist.matchPrecache(path);
      if (copy) event.waitUntil(tell(event.clientId));
      return copy;
    },
  }));
});
serwist.addEventListeners();
