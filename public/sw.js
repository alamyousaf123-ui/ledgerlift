/* LedgerLift network-only service worker.
   It enables the browser install lifecycle without caching private files,
   customer sessions, payment pages, or invoice documents. */
self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  event.respondWith(fetch(event.request));
});
