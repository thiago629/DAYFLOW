"use client";
import { useEffect, useState } from "react";

/** Registra el service worker y avisa cuando hay una versión nueva; solo recarga si el usuario lo pide. */
export function RegisterSW() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    let reloading = false;
    const onChange = () => { if (!reloading) { reloading = true; window.location.reload(); } };
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
      // Comprueba si hay versión nueva al volver a la app.
      const check = () => document.visibilityState === "visible" && reg.update().catch(() => undefined);
      document.addEventListener("visibilitychange", check);
    }).catch(() => undefined);
    // Primera instalación: activar sin recargar. Actualizaciones: recargar solo tras pulsar «Actualizar».
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (window.__dfUpdate) onChange(); });
  }, []);

  if (!waiting) return null;
  return (
    <div role="status" className="print:hidden fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-xl md:bottom-6">
      <span className="flex-1">Hay una versión nueva de DAYFLOW.</span>
      <button className="rounded-lg px-2 py-1 text-white/70 hover:text-white" onClick={() => setWaiting(null)}>Luego</button>
      <button className="rounded-lg bg-white px-3 py-1.5 font-medium text-ink"
        onClick={() => { window.__dfUpdate = true; waiting.postMessage("SKIP_WAITING"); }}>Actualizar</button>
    </div>
  );
}

declare global { interface Window { __dfUpdate?: boolean } }
