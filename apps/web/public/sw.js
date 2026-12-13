const CACHE_NAME = "gympass-web-shell-v5";
const SHELL_ASSETS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];
const EXERCISE_ASSETS = [
  "/exercises/assisted-pull-up.webp",
  "/exercises/barbell-back-squat.webp",
  "/exercises/cable-face-pull.webp",
  "/exercises/cable-tricep-pushdown.webp",
  "/exercises/captains-chair-knee-raise.webp",
  "/exercises/chest-press-machine.webp",
  "/exercises/dumbbell-bicep-curl.webp",
  "/exercises/dumbbell-lateral-raise.webp",
  "/exercises/dumbbell-shoulder-press.webp",
  "/exercises/flat-barbell-bench-press.webp",
  "/exercises/forearm-plank.webp",
  "/exercises/incline-dumbbell-press.webp",
  "/exercises/kneeling-cable-crunch.webp",
  "/exercises/lat-pulldown.webp",
  "/exercises/leg-press.webp",
  "/exercises/overhead-cable-tricep-extension.webp",
  "/exercises/pec-deck-fly.webp",
  "/exercises/romanian-deadlift.webp",
  "/exercises/seated-cable-row.webp",
  "/exercises/seated-leg-curl.webp",
  "/exercises/single-arm-dumbbell-row.webp",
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
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(SHELL_ASSETS);
      // Precache all 21 exercise diagrams (~281 KB total) without letting a single flaky request abort install
      await Promise.allSettled(
        EXERCISE_ASSETS.map((url) =>
          fetch(url, { cache: "no-cache" }).then((res) => {
            if (res.ok) {
              return cache.put(url, res);
            }
          }),
        ),
      );
    }),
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

  // Cache-first for content-hashed production Next.js assets, default icons, and exercise .webp diagrams
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/exercises/")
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
