"use client";
import { useEffect, useState } from "react";

/**
 * Experiencia de instalación por detección de capacidades (no solo por user-agent):
 *  - beforeinstallprompt disponible (Chrome/Edge/Samsung en Android y escritorio) → botón real.
 *  - iPhone/iPad → guía «Compartir → Añadir a pantalla de inicio» (iOS no permite lanzar la instalación).
 *  - Otros → instrucciones del menú del navegador o abrir en el navegador.
 */
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type InstallState = "checking" | "installed" | "available" | "ios" | "instructions" | "installing" | "dismissed";

const DISMISS_KEY = "df_install_dismissed"; // preferencia no sensible

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function isIOS() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

export function useInstall() {
  const [state, setState] = useState<InstallState>("checking");
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  useEffect(() => {
    if (standalone()) { setState("installed"); return; }
    setState(isIOS() ? "ios" : "instructions");
    const onBip = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); setState("available"); };
    const onInstalled = () => { setEvt(null); setState("installed"); };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  const install = async () => {
    if (!evt) return;
    setState("installing");
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    setEvt(null);
    setState(outcome === "accepted" ? "installed" : "dismissed");
  };
  return { state, install };
}

function ShareIcon() {
  return <svg aria-hidden viewBox="0 0 24 24" className="inline size-5 align-text-bottom" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>;
}
function PlusIcon() {
  return <svg aria-hidden viewBox="0 0 24 24" className="inline size-5 align-text-bottom" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" /></svg>;
}

export function IOSGuide() {
  const steps: [React.ReactNode, string][] = [
    [<>Abre esta página en <b>Safari</b> (en iOS 16.4+ también sirven otros navegadores).</>, "1"],
    [<>Pulsa <b>Compartir</b> <ShareIcon /> en la barra inferior (o superior en iPad).</>, "2"],
    [<>Desliza y elige <b>Añadir a pantalla de inicio</b> <PlusIcon />.</>, "3"],
    [<>Comprueba que el nombre es <b>DAYFLOW</b> y pulsa <b>Añadir</b>.</>, "4"],
    [<>Abre DAYFLOW desde su icono: se abrirá como una app, sin barra del navegador.</>, "5"],
  ];
  return (
    <ol className="space-y-3">
      {steps.map(([t, n]) => (
        <li key={n} className="flex gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-white">{n}</span>
          <span className="pt-0.5 text-[15px]">{t}</span>
        </li>
      ))}
    </ol>
  );
}

export function BrowserMenuGuide() {
  return (
    <ul className="space-y-2 text-[15px]">
      <li><b>Android (Chrome, Samsung Internet, Edge):</b> menú <b>⋮</b> → <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b>.</li>
      <li><b>Ordenador (Chrome o Edge):</b> icono de instalar en la barra de direcciones, o menú → <b>Instalar DAYFLOW</b>.</li>
      <li><b>Safari en Mac (macOS 14+):</b> menú <b>Archivo</b> → <b>Añadir al Dock</b>.</li>
      <li><b>Firefox:</b> no instala apps web en ordenador; puedes usar DAYFLOW en el navegador con normalidad.</li>
    </ul>
  );
}

/** Bloque completo de instalación (para /download y Perfil). */
export function InstallPanel({ openHref = "/today" }: { openHref?: string }) {
  const { state, install } = useInstall();
  if (state === "checking") return <p className="muted">Comprobando tu dispositivo…</p>;
  if (state === "installed") return (
    <div className="space-y-3">
      <p className="rounded-xl bg-brand-soft px-3 py-2 text-brand">DAYFLOW ya está instalada en este dispositivo.</p>
      <a href={openHref} className="btn">Abrir DAYFLOW</a>
    </div>
  );
  return (
    <div className="space-y-4">
      {state === "available" || state === "installing" ? (
        <button className="btn w-full py-3 text-base sm:w-auto" onClick={install} disabled={state === "installing"}>
          {state === "installing" ? "Instalando…" : "Instalar DAYFLOW"}
        </button>
      ) : state === "ios" ? <IOSGuide /> : (
        <>
          {state === "dismissed" && <p className="muted">Has cancelado la instalación. Puedes hacerlo cuando quieras desde el menú del navegador:</p>}
          <BrowserMenuGuide />
        </>
      )}
      <p className="muted">¿Prefieres no instalarla? <a className="link" href={openHref}>Usar DAYFLOW en el navegador</a></p>
    </div>
  );
}

/** Tarjeta discreta dentro de la app; no vuelve a aparecer si el usuario la cierra. */
export function InstallCard() {
  const { state, install } = useInstall();
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(localStorage.getItem(DISMISS_KEY) === "1"); }, []);
  if (hidden || state === "checking" || state === "installed" || state === "dismissed") return null;
  const close = () => { localStorage.setItem(DISMISS_KEY, "1"); setHidden(true); };
  return (
    <aside className="card flex items-center gap-3">
      <img src="/icons/icon-192.png" alt="" className="size-11 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Instala DAYFLOW</p>
        <p className="text-xs text-muted">{state === "ios" ? "Compartir → Añadir a pantalla de inicio" : "Ábrela como una app, con su icono"}</p>
      </div>
      {state === "available" ? <button className="btn py-1.5 text-sm" onClick={install}>Instalar</button>
        : <a href="/download#instalar" className="btn-ghost py-1.5">Cómo</a>}
      <button aria-label="No mostrar más" className="px-1 text-muted hover:text-ink" onClick={close}>✕</button>
    </aside>
  );
}
