/**
 * The worker of a build with the copies switched off. A browser that has a
 * worker looks for a newer one whenever a page of the site is opened, also
 * when that page does not come up. So this reaches every device with a copy,
 * and asks nothing of the pages. It removes all copies and then itself.
 */
export const FORGET = `
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) await caches.delete(name);
  await self.registration.unregister();
})()));
`;
