"use client";
import { useEffect, useState } from "react";

export function EnableBrowserNotifications() {
  const [state, setState] = useState<"unsupported" | NotificationPermission | null>(null);
  useEffect(() => { setState("Notification" in window ? Notification.permission : "unsupported"); }, []);
  if (state === null) return null;
  if (state === "unsupported") return <p className="muted">Este navegador no admite notificaciones.</p>;
  if (state === "granted") return <p className="muted">Notificaciones del navegador activadas mientras DAYFLOW esté abierto.</p>;
  if (state === "denied") return <p className="muted">Has bloqueado las notificaciones para este sitio. Puedes cambiarlo en los ajustes del navegador.</p>;
  return <button type="button" className="btn-ghost" onClick={async () => setState(await Notification.requestPermission())}>Activar notificaciones del navegador</button>;
}
