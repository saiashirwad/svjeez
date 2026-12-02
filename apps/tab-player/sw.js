// The app shell for offline starts. Hand-written: the build fills in the two names below (see vite.config.ts).
// Pages and assets come from the cache first; the sync Worker, on another origin, is never touched.
const SHELL = "shell-__BUILD__";
const PRECACHE = "__PRECACHE__".split(",");
/** Other origins whose files the page needs: the fonts. */
const FILES = new Set(["cdn.jsdelivr.net"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== SHELL).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || (url.origin !== location.origin && !FILES.has(url.hostname))) {
    return;
  }
  event.respondWith(
    caches.open(SHELL).then(async (cache) => {
      // Any address of the app is the one page: `?score=` is for the page to read.
      const key = request.mode === "navigate" ? "/index.html" : request;
      const kept = await cache.match(key, { ignoreSearch: request.mode === "navigate" });

      if (kept !== undefined) {
        return kept;
      }
      const response = await fetch(request);

      if (response.ok || response.type === "opaque") {
        await cache.put(request, response.clone());
      }

      return response;
    }),
  );
});
