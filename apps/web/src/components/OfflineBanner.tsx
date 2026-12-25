"use client";
import { useEffect, useState } from "react";

/** Indicador de conexión: explica qué no funciona sin internet. Nada se guarda en el dispositivo. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const up = () => setOffline(!navigator.onLine);
    up();
    window.addEventListener("online", up);
    window.addEventListener("offline", up);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", up); };
  }, []);
  if (!offline) return null;
  return (
    <div role="alert" className="sticky top-0 z-50 bg-warn px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-center text-sm font-medium text-white">
      Sin conexión. Puedes seguir leyendo esta pantalla, pero guardar cambios, el asistente y el escaneo necesitan internet.
    </div>
  );
}
