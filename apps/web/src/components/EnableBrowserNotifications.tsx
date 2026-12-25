"use client";
import { useEffect, useState } from "react";

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/**
 * Permiso de notificaciones (siempre tras pulsar un botón, nunca automático) y suscripción Web Push.
 * En iPhone/iPad, Web Push solo existe con DAYFLOW instalada en la pantalla de inicio (iOS 16.4+).
 */
export function EnableBrowserNotifications({ vapidPublicKey }: { vapidPublicKey?: string | null }) {
  const [perm, setPerm] = useState<"unsupported" | NotificationPermission | null>(null);
  const [push, setPush] = useState<"off" | "on" | "busy" | "unavailable">("off");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setPerm("Notification" in window ? Notification.permission : "unsupported");
    const supported = "serviceWorker" in navigator && "PushManager" in window && Boolean(vapidPublicKey);
    if (!supported) { setPush("unavailable"); return; }
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setPush(s ? "on" : "off")).catch(() => setPush("unavailable"));
  }, [vapidPublicKey]);

  const enable = async () => {
    setMsg("");
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p !== "granted" || push === "unavailable") return;
    setPush("busy");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidPublicKey!) });
      const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!r.ok) throw new Error(String(r.status));
      setPush("on");
    } catch { setPush("off"); setMsg("No se pudo activar el aviso con la app cerrada en este navegador."); }
  };

  const disable = async () => {
    setPush("busy");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
      await sub.unsubscribe().catch(() => undefined);
    }
    setPush("off");
  };

  if (perm === null) return null;
  if (perm === "unsupported") return <p className="muted">Este navegador no admite notificaciones. En iPhone, instala DAYFLOW en la pantalla de inicio (iOS 16.4 o posterior).</p>;
  if (perm === "denied") return <p className="muted">Has bloqueado las notificaciones para este sitio. Puedes cambiarlo en los ajustes del navegador.</p>;
  return (
    <div className="space-y-2 text-sm">
      {perm === "default" && <button type="button" className="btn-ghost" onClick={enable}>Activar notificaciones</button>}
      {perm === "granted" && push === "on" && (
        <p className="flex flex-wrap items-center gap-2 text-muted">Avisos activados, también con la app cerrada. <button className="link" onClick={disable}>Desactivar en este dispositivo</button></p>
      )}
      {perm === "granted" && push === "off" && <p className="flex flex-wrap items-center gap-2 text-muted">Avisos con la app abierta activados. <button className="link" onClick={enable}>Recibirlos también con la app cerrada</button></p>}
      {perm === "granted" && push === "unavailable" && <p className="text-muted">Avisos activados mientras DAYFLOW esté abierta.{!vapidPublicKey && " Los avisos con la app cerrada aún no están configurados en el servidor."}</p>}
      {push === "busy" && <p className="text-muted">Un momento…</p>}
      {msg && <p className="text-danger">{msg}</p>}
    </div>
  );
}
