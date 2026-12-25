import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/server/db";
import { currentUserId } from "@/server/session";
import { readUtm, recordVisit, utmQuery } from "@/core/distribution";
import { STORE_LINKS } from "@/core/store-links";
import { aiConfigured } from "@/core/ai/gateway";
import { Badge, HeroScene, Logo, type IconName, type Tone } from "@/components/art";
import { BrowserMenuGuide, InstallPanel, IOSGuide } from "@/components/InstallDayflow";

export const metadata: Metadata = {
  title: "Instala DAYFLOW",
  description: "DAYFLOW organiza tu día, tu casa y tu familia: tareas, calendario, comidas, listas, inventario, presupuesto y entrenos. Instálala gratis desde el navegador en iPhone, Android y ordenador.",
  openGraph: { title: "DAYFLOW — Tu sistema operativo personal", description: "Tu día, tu casa y tu familia, en un solo lugar. Instálala desde el navegador.", images: ["/icons/icon-512.png"], type: "website", locale: "es_ES" },
  robots: { index: true, follow: true },
};

const FEATURES: { icon: IconName; tone: Tone; title: string; text: string; ai?: boolean }[] = [
  { icon: "tasks", tone: "brand", title: "Planificación diaria", text: "Tareas y calendario en una sola vista de «Hoy», con avisos de lo que vence." },
  { icon: "meal", tone: "peach", title: "Plan de comidas", text: "Menús semanales que respetan alergias y preferencias, con lista de compra automática." },
  { icon: "list", tone: "sky", title: "Listas inteligentes", text: "Escribe «leche, 2 kg de arroz y pan» y se ordena sola. Compartidas con tu casa." },
  { icon: "camera", tone: "rose", title: "SCAN MY HOME", text: "Haz una foto a la nevera o la despensa y revisa lo que DAYFLOW detecta.", ai: true },
  { icon: "wallet", tone: "violet", title: "SMART RECEIPTS", text: "Foto del ticket → gasto y productos listos para revisar y guardar.", ai: true },
  { icon: "sparkle", tone: "violet", title: "JUST TELL DAYFLOW", text: "«Mañana a las 10 dentista y compra leche»: tú confirmas, DAYFLOW lo organiza.", ai: true },
  { icon: "dumbbell", tone: "brand", title: "FITNESS PLANNER", text: "Rutinas, sesiones en tu calendario, series y mejores marcas." },
  { icon: "wallet", tone: "sun", title: "BUDGET INTELLIGENCE", text: "Presupuestos semanales o mensuales, gastos al céntimo y previsión de comidas." },
  { icon: "home", tone: "peach", title: "HOME & FAMILY", text: "Hogar compartido con roles, inventario de casa y perfiles de menores." },
];

export default async function DownloadPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const utm = readUtm(sp);
  await recordVisit(await getDb(), utm).catch(() => undefined); // estadística agregada, nunca bloquea la página
  const signedIn = Boolean(await currentUserId());
  const q = utmQuery(utm);
  const ai = aiConfigured();

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4">
        <Logo />
        <Link href={signedIn ? "/today" : `/login${q}`} className="btn-ghost">{signedIn ? "Abrir DAYFLOW" : "Entrar"}</Link>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2f6f5e] via-[#3a8670] to-[#6fbf9c] px-6 pt-8 pb-40 text-white shadow-xl shadow-brand/20 md:px-10 md:py-14">
          <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-white/10" />
          <HeroScene className="pointer-events-none absolute -bottom-3 right-0 w-full max-w-[460px] md:w-1/2" />
          <div className="relative md:max-w-[52%]">
            <p className="text-sm font-semibold tracking-[0.2em] text-white/80">YOUR PERSONAL LIFE OPERATING SYSTEM</p>
            <h1 className="mt-3 text-4xl font-bold leading-tight tracking-tight md:text-5xl">Tu día, tu casa y tu familia, en un solo lugar.</h1>
            <p className="mt-4 text-lg text-white/85">Tareas, calendario, comidas, listas, inventario, presupuesto y entrenos que se coordinan solos. Gratis, desde el navegador, sin tiendas de apps.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#instalar" className="rounded-xl bg-white px-5 py-3 font-semibold text-brand shadow-md hover:shadow-lg">Instalar DAYFLOW</a>
              <Link href={signedIn ? "/today" : `/register${q}`} className="rounded-xl border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">{signedIn ? "Abrir en el navegador" : "Crear cuenta gratis"}</Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="feat-h" className="mt-14">
          <h2 id="feat-h" className="text-2xl font-bold tracking-tight md:text-3xl">Todo lo que DAYFLOW hace por ti</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="card card-hover">
                <Badge icon={f.icon} tone={f.tone} />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted">{f.text}</p>
                {f.ai && !ai && <p className="mt-2 text-xs font-medium text-warn">Funciona con IA; aún no está activada en esta instalación.</p>}
              </li>
            ))}
          </ul>
        </section>

        <section id="instalar" aria-labelledby="inst-h" className="mt-14 scroll-mt-6">
          <h2 id="inst-h" className="text-2xl font-bold tracking-tight md:text-3xl">Instálala en tu dispositivo</h2>
          <p className="muted mt-2 max-w-2xl">DAYFLOW es una app web: se instala desde el navegador, ocupa muy poco y se actualiza sola. No necesitas App Store ni Google Play.</p>
          <div className="card mt-6 border-brand/30 p-6">
            <h3 className="h2 mb-4">En este dispositivo</h3>
            <InstallPanel openHref={signedIn ? "/today" : `/register${q}`} />
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <details className="card" open>
              <summary className="cursor-pointer font-semibold">iPhone y iPad</summary>
              <div className="mt-4"><IOSGuide /></div>
            </details>
            <details className="card" open>
              <summary className="cursor-pointer font-semibold">Android y ordenador</summary>
              <div className="mt-4"><BrowserMenuGuide /></div>
            </details>
          </div>
          {(STORE_LINKS.appStore || STORE_LINKS.googlePlay) && (
            <p className="mt-6 flex gap-3">
              {STORE_LINKS.appStore && <a className="btn-ghost" href={STORE_LINKS.appStore}>App Store</a>}
              {STORE_LINKS.googlePlay && <a className="btn-ghost" href={STORE_LINKS.googlePlay}>Google Play</a>}
            </p>
          )}
        </section>

        <section className="mt-14 grid gap-4 md:grid-cols-3">
          {[
            ["Privada por diseño", "Sin publicidad ni venta de datos. Tus alergias y gastos solo los ves tú (o tu hogar, si lo decides)."],
            ["Se actualiza sola", "Cada mejora llega al abrir la app. Nunca tendrás que reinstalar."],
            ["Para toda la familia", "Invita a tu casa con un enlace y compartid listas, tareas y presupuesto."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-2xl bg-white/70 p-5"><h3 className="font-semibold">{t}</h3><p className="mt-1 text-sm text-muted">{d}</p></div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line/70 py-6 text-center text-xs text-muted">DAYFLOW · Una web. Una aplicación. Un QR.</footer>
    </div>
  );
}
