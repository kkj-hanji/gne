/* GNDEC Pulse service worker — offline-first shell + data snapshot. */
const VERSION = "gndec-pulse-v26";
const CORE = [
  "./",
  "index.html",
  "css/app.css",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "js/app.js",
  "js/store.js",
  "js/ui.js",
  "js/data.js",
  "js/router.js",
  "js/search.js",
  "js/brain.js",
  "js/language.js",
  "js/calculators.js",
  "js/study.js",
  "js/views/home.js",
  "js/views/welcome.js",
  "js/views/timetable.js",
  "js/views/rooms.js",
  "js/views/exams.js",
  "js/views/notices.js",
  "js/views/syllabus.js",
  "js/views/papers.js",
  "js/views/faculty.js",
  "js/views/teachers.js",
  "js/views/locations.js",
  "js/views/directory.js",
  "js/views/downloads.js",
  "js/views/ask.js",
  "js/views/settings.js",
  "js/views/tools.js",
  "js/views/entry-modal.js",
  "data/meta.json",
  "data/timetable.json",
  "data/notices.json",
  "data/campus.json",
  "data/datesheet.json",
  "data/syllabus.json",
  "data/first-year.json",
  "data/faculty.json",
  "data/papers-official.json",
  "data/paper-archive.json",
  "data/roster.json",
  "data/locations.json",
  "data/college.json",
  "data/exam-notices.json",
  "data/room-timetables.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;
  const skipCacheWrite = req.cache === "no-store" || url.searchParams.has("pulse-check");

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put("index.html", copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => (await caches.match("index.html")) || (await caches.match("./")) || new Response("GNDEC Pulse is offline and not cached yet. Reconnect once to install the offline snapshot.", { status: 503, headers: { "Content-Type": "text/plain" } }))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((res) => {
        if (!skipCacheWrite && res && res.ok && url.protocol.startsWith("http")) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      // stale-while-revalidate: fast offline-first response, updated in background
      if (cached) { event.waitUntil(network.catch(() => {})); return cached; }
      return network;
    })
  );
});

self.addEventListener("message", (event) => {
  const type = event.data?.type;
  if (type === "SKIP_WAITING") { self.skipWaiting(); return; }
  if (type === "REFRESH_CACHE") {
    event.waitUntil((async () => {
      const cache = await caches.open(VERSION);
      let updated = 0;
      let failed = 0;
      await Promise.allSettled(CORE.map(async (path) => {
        try {
          const res = await fetch(new URL(path, self.registration.scope).href, { cache: "reload" });
          if (res && res.ok) { await cache.put(path, res); updated++; }
          else failed++;
        } catch { failed++; /* keep previous cached copy */ }
      }));
      const reply = { type: "CACHE_REFRESHED", ok: failed === 0, updated, failed, total: CORE.length, at: new Date().toISOString() };
      try { event.ports?.[0]?.postMessage(reply); } catch { /* port closed */ }
    })());
    return;
  }
  if (type === "CLEAR_CACHE") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  }
});
