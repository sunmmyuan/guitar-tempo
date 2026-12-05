// The registration URL carries a per-build id, so every deploy gets a fresh
// worker, a fresh cache, and a cache-busted page load.
const VERSION = new URL(self.location.href).searchParams.get("v") || "v4";
const CACHE = `qinfang-${VERSION}`;
const SCOPE = self.registration.scope;
const INDEX = new URL("./", SCOPE).href;
const CORE = [
  INDEX,
  new URL("manifest.webmanifest", SCOPE).href,
  new URL("icon-192.png", SCOPE).href,
  new URL("icon-512.png", SCOPE).href,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const stale = keys.filter((key) => key.startsWith("qinfang-") && key !== CACHE);
    const wasUpdate = stale.length > 0;
    await Promise.all(stale.map((key) => caches.delete(key)));
    await self.clients.claim();

    // On a real update, force every open page through a cache-busted reload so
    // the phone stops showing the previous build.
    if (wasUpdate) {
      const clients = await self.clients.matchAll({ type: "window" });
      await Promise.all(clients.map(async (client) => {
        try {
          const url = new URL(client.url);
          url.searchParams.set("v", CACHE);
          await client.navigate(url.href);
        } catch {
          // Client may be gone; nothing to reload.
        }
      }));
    }
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  // Pages: bypass both the HTTP and CDN cache with a versioned URL so a new
  // deploy shows up, and keep a copy for offline use.
  if (request.mode === "navigate") {
    const busted = new URL(request.url);
    busted.searchParams.set("v", CACHE);
    event.respondWith(
      fetch(busted.href, { cache: "no-store" })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(INDEX, copy));
          return response;
        })
        .catch(() => caches.match(INDEX).then((hit) => hit || caches.match(request))),
    );
    return;
  }

  // Assets are content-hashed by Vite, so cache-first is safe and works offline.
  event.respondWith(
    caches.match(request).then((hit) => hit || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })),
  );
});
