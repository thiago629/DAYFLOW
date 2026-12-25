"use client";
import { logoutAction } from "@/server/actions";

/**
 * Cerrar sesión limpia también este dispositivo: baja de avisos push (para que no lleguen avisos
 * de esta cuenta a quien use el móvil después) y vacía la caché de recursos del service worker.
 */
async function cleanupDevice() {
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      reg?.active?.postMessage("CLEAR_RUNTIME");
    }
    localStorage.removeItem("df_install_dismissed");
  } catch { /* nunca bloquea el cierre de sesión */ }
}

export function LogoutButton({ all = false, children }: { all?: boolean; children: React.ReactNode }) {
  return (
    <form action={async (fd) => { await cleanupDevice(); await logoutAction(fd); }}>
      {all && <input type="hidden" name="all" value="1" />}
      <button className="btn-ghost">{children}</button>
    </form>
  );
}
