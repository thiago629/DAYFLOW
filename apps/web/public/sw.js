// DAYFLOW service worker: instalable y con página sin conexión.
// Solo se cachea la página /offline y el icono. Los datos personales NUNCA se guardan en caché.
const CACHE = "dayflow-v1";
const OFFLINE = "/offline";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icon.svg"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.mode !== "navigate") return; // solo navegaciones; el resto va a red
  e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
});
