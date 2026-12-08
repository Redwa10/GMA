const CACHE_NAME = "gympass-web-shell-v4";
const SHELL_ASSETS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];
const IS_LOCAL_DEV =
  self.location.hostname === "localhost" ||
  self.location.hostname === "127.0.0.1";

function isOfflineNavigablePath(pathname) {
  return (
    pathname === "/checkin" ||
    pathname === "/m" ||
    pathname.startsWith("/m/")
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("gympass-web-shell-") && key !== CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") {
    return;
  }

  const url = new URL(req.url);

  // Never cache Supabase, API routes (including /api/pwa-icon), or any manifest.webmanifest
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.endsWith("/manifest.webmanifest") ||
    url.hostname.includes("supabase")
  ) {
    return;
  }

  // Always use network-first for HTML navigation requests; cache /checkin and /m/* shells for offline use
  if (req.mode === "navigate") {
    const cacheable = isOfflineNavigablePath(url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && cacheable) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          cacheable
            ? caches.match(req).then((cached) => cached || Response.error())
            : Response.error(),
        ),
    );
    return;
  }

  // Never cache /_next/static/ on localhost/127.0.0.1 (dev chunks are not content-hashed)
  if (url.pathname.startsWith("/_next/static/") && IS_LOCAL_DEV) {
    return;
  }

  // Cache-first for content-hashed production Next.js assets and default fallback icons
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/")
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      }),
    );
  }
});
