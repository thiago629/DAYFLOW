"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const POLL_MS = 15_000;
type Changes = { mark: string | null; unread: number; latest: { id: string; title: string; link: string | null }[] };

/**
 * Tiempo real por sondeo: si otro miembro del hogar (u otro dispositivo) cambia algo, la vista se
 * actualiza sola. No refresca mientras escribes en un formulario, para no perder lo tecleado.
 * Si el usuario lo permitió, los avisos nuevos se muestran también como notificación del navegador.
 */
export function LiveRefresh() {
  const router = useRouter();
  const mark = useRef<string | null | undefined>(undefined);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let stopped = false;
    const shown = new Set<string>(JSON.parse(sessionStorage.getItem("df_shown") ?? "[]"));
    const typing = () => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement;
    };
    async function tick() {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/changes", { cache: "no-store" });
        if (!res.ok) return;
        const d = (await res.json()) as Changes;
        setUnread(d.unread);
        if (mark.current !== undefined && d.mark !== mark.current && !typing()) router.refresh();
        if (mark.current === undefined || !typing()) mark.current = d.mark;
        if ("Notification" in window && Notification.permission === "granted") {
          for (const n of d.latest) {
            if (shown.has(n.id)) continue;
            shown.add(n.id);
            const note = new Notification("DAYFLOW", { body: n.title, tag: n.id });
            note.onclick = () => { window.focus(); if (n.link) router.push(n.link); };
          }
          sessionStorage.setItem("df_shown", JSON.stringify([...shown].slice(-200)));
        }
      } catch { /* sin red: se reintenta en el siguiente ciclo */ }
    }
    tick();
    const id = setInterval(tick, POLL_MS);
    const onVis = () => tick();
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [router]);

  return (
    <Link href="/notifications" aria-label={`Avisos${unread ? `: ${unread} sin leer` : ""}`}
      className="fixed bottom-20 right-4 z-30 flex size-11 items-center justify-center rounded-full border border-line bg-white shadow-sm md:relative md:bottom-auto md:right-auto md:ml-3 md:mt-4">
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {unread > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
    </Link>
  );
}
