import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Service worker servido por Next con la versión del build incrustada: cada despliegue cambia el
 * fichero byte a byte, el navegador detecta la versión nueva y la app ofrece «Actualizar».
 */
export const dynamic = "force-dynamic";

function buildId(): string {
  try { return readFileSync(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim(); } catch { return "dev"; }
}

const SW = (version: string) => `// DAYFLOW service worker · versión ${version}
const VERSION = ${JSON.stringify(version)};
const STATIC_CACHE = "dayflow-static-" + VERSION;
const SHELL_CACHE = "dayflow-shell-" + VERSION;
const OFFLINE_URL = "/offline";
const SHELL = [OFFLINE_URL, "/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

// Instalación: solo la página sin conexión y los iconos. NO se activa sola: espera a que el
// usuario pulse «Actualizar» (mensaje SKIP_WAITING) para no recargar en mitad de un formulario.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keep = new Set([STATIC_CACHE, SHELL_CACHE]);
    for (const k of await caches.keys()) if (k.startsWith("dayflow-") && !keep.has(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
  if (e.data === "CLEAR_RUNTIME") caches.delete(STATIC_CACHE);
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Recursos estáticos con hash (inmutables) e iconos públicos: primero caché.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/icon.svg") {
    e.respondWith(caches.open(STATIC_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === "basic") c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // Navegación: siempre red. Las páginas son personales y NUNCA se guardan en caché.
  // Sin conexión → página /offline genérica (no contiene datos de nadie).
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) || new Response("Sin conexión", { status: 503 })));
  }
  // Todo lo demás (API, datos, acciones): red directa, sin caché.
});

// Avisos push (cuando el servidor tiene claves VAPID y el usuario los ha activado).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "DAYFLOW", body: e.data && e.data.text() }; }
  const link = typeof d.link === "string" && d.link.startsWith("/") ? d.link : "/notifications";
  e.waitUntil(self.registration.showNotification(d.title || "DAYFLOW", {
    body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: d.tag, data: { link },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || "/notifications";
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if ("focus" in c) { await c.navigate(link).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(link);
  })());
});
`;

export function GET() {
  return new Response(SW(buildId()), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
