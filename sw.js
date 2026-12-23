/* FORGE 5.1 — PERFECTION UPDATE · Service Worker 3.1
   Scoped versioned caches, safe updates, offline-first fallback.
   Only deletes FORGE caches created under this exact registration scope. */
const scopeKey = "forge-web:" + self.registration.scope + ":";
const BUILD = "5.1.0-20261223";
const version = scopeKey + BUILD;
const PRECACHE = [
  "./",
  "./index.html",
  "./app.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
  "./manifest.webmanifest",
];
const ACTIVE_WORKOUT = new Set();

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(PRECACHE))
      .then(async () => {
        // A new worker has its own globals: ask live clients directly whether
        // a workout is in progress before activating.
        if (await anyActiveWorkout()) return;
        return self.skipWaiting();
      }),
  );
});

function anyActiveWorkout() {
  return new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    let total = 0, answered = 0, active = false, done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      self.removeEventListener("message", listener);
      resolve(active);
    };
    const timer = setTimeout(finish, 700);
    function listener(event) {
      const d = event.data || {};
      if (d.type !== "FORGE_ACTIVE_REPLY" || d.requestId !== id) return;
      answered++;
      if (d.active) active = true;
      if (active || answered >= total) finish();
    }
    self.addEventListener("message", listener);
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      total = list.length;
      if (!total) { finish(); return; }
      for (const c of list) c.postMessage({ type: "FORGE_QUERY_ACTIVE", requestId: id });
    }).catch(() => finish());
  });
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(scopeKey) && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim())
      .then(() => notifyClients({ type: "FORGE_READY", build: BUILD })),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "FORGE_STATE" && event.source?.id) {
    if (data.active) ACTIVE_WORKOUT.add(event.source.id);
    else ACTIVE_WORKOUT.delete(event.source.id);
    // Unblock the waiting worker once the last active workout has finished.
    if (!ACTIVE_WORKOUT.size) self.registration.waiting?.postMessage({ type: "SKIP_WAITING" });
  }
  if (data.type === "SKIP_WAITING") {
    ACTIVE_WORKOUT.clear();
    self.skipWaiting();
  }
});

async function notifyClients(payload) {
  try {
    const list = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
    for (const c of list) c.postMessage(payload);
  } catch {}
}

async function staleWhileRevalidate(request, cache) {
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then(async (response) => {
      if (response && response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);
  if (cached) {
    network.catch(() => {});
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  const shell = await cache.match("./index.html");
  return shell || new Response("FORGE недоступен офлайн", { status: 503, statusText: "Offline" });
}

async function networkFirst(request, cache) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put("./index.html", response.clone());
    }
    return response;
  } catch {
    return (
      (await cache.match("./index.html")) ||
      (await cache.match("./")) ||
      new Response("FORGE недоступен офлайн", { status: 503, statusText: "Offline" })
    );
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname))
    return;
  if (url.pathname.endsWith("/sw.js")) return;
  event.respondWith(
    caches.open(version).then((cache) =>
      req.mode === "navigate"
        ? networkFirst(req, cache)
        : staleWhileRevalidate(req, cache),
    ),
  );
});
