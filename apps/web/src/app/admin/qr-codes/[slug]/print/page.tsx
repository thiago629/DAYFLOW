import { getDb } from "@/server/db";
import { requireAdminPage } from "@/server/admin";
import { campaignUrl, getCampaign, publicOrigin, qrSvg } from "@/core/distribution";
import { HeroScene, Logo } from "@/components/art";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "Material imprimible", robots: { index: false } };

// Tamaños de letra en unidades del propio formato (pt para papel, px para redes), no de la pantalla.
const FORMATS = {
  a5: { w: "148mm", h: "210mm", label: "Folleto A5", qr: "52mm", tag: "7pt", h1: "17pt", cta: "13pt", url: "9pt", step: "7.5pt", scene: "30mm" },
  a4: { w: "210mm", h: "297mm", label: "Póster A4", qr: "78mm", tag: "10pt", h1: "26pt", cta: "19pt", url: "13pt", step: "11pt", scene: "44mm" },
  story: { w: "1080px", h: "1920px", label: "Instagram Story (1080×1920)", qr: "520px", tag: "30px", h1: "84px", cta: "60px", url: "40px", step: "34px", scene: "300px" },
  post: { w: "1080px", h: "1350px", label: "Instagram post (1080×1350)", qr: "400px", tag: "24px", h1: "60px", cta: "44px", url: "30px", step: "26px", scene: "180px" },
} as const;

export default async function PrintPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) {
  const userId = await requireAdminPage();
  const { slug } = await params;
  const sp = await searchParams;
  const f = FORMATS[(sp.f as keyof typeof FORMATS) in FORMATS ? (sp.f as keyof typeof FORMATS) : "a5"];
  const c = await getCampaign(await getDb(), userId, slug);
  const origin = publicOrigin();
  const url = campaignUrl(c, origin.origin);
  const svg = await qrSvg(url);
  const display = new URL(url).host + "/download";
  const pageCss = f.w.endsWith("mm") ? `@page { size: ${f.w} ${f.h}; margin: 0 }` : "";

  return (
    <div className="bg-paper py-6 print:bg-white print:p-0">
      <style>{`${pageCss} @media print { .no-print { display: none !important } body { background: white } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-3xl items-center justify-between px-4">
        <p className="text-sm text-muted">{f.label} · {c.name}{!origin.production && " · STAGING (no imprimir)"}</p>
        <PrintButton />
      </div>
      <section style={{ width: f.w, height: f.h }} className="relative mx-auto flex flex-col items-center overflow-hidden bg-gradient-to-b from-[#2f6f5e] to-[#3a8670] text-center text-white shadow-xl print:shadow-none">
        {!origin.production && <p className="w-full bg-warn py-1 font-bold" style={{ fontSize: f.step }}>STAGING · QR DE PRUEBAS · NO IMPRIMIR</p>}
        <div className="mt-[6%] rounded-2xl bg-white/95 px-4 py-2"><Logo /></div>
        <p className="mt-[3%] px-[8%] font-semibold tracking-[0.18em] text-white/85" style={{ fontSize: f.tag }}>YOUR PERSONAL LIFE OPERATING SYSTEM</p>
        <h1 className="mt-[2%] px-[8%] font-bold leading-tight" style={{ fontSize: f.h1 }}>Tu día, tu casa y tu familia, en un solo lugar.</h1>
        {/* El QR va sobre blanco, con su zona tranquila, sin logotipos ni adornos encima. */}
        <div className="mt-[4%] shrink-0 rounded-3xl bg-white p-[1.5%] shadow-lg" style={{ width: f.qr }} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="mt-[3%] font-bold" style={{ fontSize: f.cta }}>ESCANEA EL QR</p>
        <p className="font-mono text-white/90" style={{ fontSize: f.url }}>{display}</p>
        <div className="mt-[3%] grid w-[80%] grid-cols-2 gap-[3%]" style={{ fontSize: f.step }}>
          <div className="rounded-xl bg-white/15 p-[4%]"><b>iPhone</b><br />Compartir → Añadir a pantalla de inicio</div>
          <div className="rounded-xl bg-white/15 p-[4%]"><b>Android</b><br />Instalar DAYFLOW</div>
        </div>
        {/* Decoración en su propio bloque inferior: nunca se superpone al QR. */}
        <div className="mt-auto w-full shrink-0 overflow-hidden" style={{ height: f.scene }}>
          <HeroScene className="h-full w-full" />
        </div>
      </section>
    </div>
  );
}
