import Link from "next/link";
import { getDb } from "@/server/db";
import { requireAdminPage } from "@/server/admin";
import { createCampaignAction, deleteCampaignAction, presetCampaignsAction } from "@/server/admin-actions";
import { APPROVED_DESTINATIONS, campaignUrl, listCampaigns, publicOrigin, qrSvg } from "@/core/distribution";
import { Logo } from "@/components/art";
import { ErrorBanner, Notice } from "@/components/ui";

export const metadata = { title: "Códigos QR", robots: { index: false } };

export default async function QrAdminPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const userId = await requireAdminPage();
  const { campaigns, stats } = await listCampaigns(await getDb(), userId);
  const origin = publicOrigin();
  const rows = await Promise.all(campaigns.map(async (c) => {
    const url = campaignUrl(c, origin.origin);
    const st = stats.find((x) => x.source === c.utm_source && x.medium === c.utm_medium && x.campaign === c.utm_campaign && x.content === (c.utm_content ?? ""));
    return { c, url, svg: await qrSvg(url), visits: st?.visits ?? 0, signups: st?.signups ?? 0 };
  }));
  const direct = stats.filter((x) => x.campaign === "direct").reduce((a, x) => ({ v: a.v + x.visits, s: a.s + x.signups }), { v: 0, s: 0 });

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <div className="mb-6 flex items-center justify-between"><Logo /><Link href="/today" className="link text-sm">Volver a la app</Link></div>
      <h1 className="h1">Códigos QR y campañas</h1>
      <p className="muted mt-1">Cada QR apunta a una ruta aprobada de DAYFLOW con parámetros de campaña. Las estadísticas son recuentos diarios agregados: sin IP, sin dispositivo, sin datos personales.</p>
      <ErrorBanner code={sp.e} />
      {sp.ok && <Notice>Campaña creada.</Notice>}
      {!origin.production && (
        <p role="alert" className="mt-4 rounded-xl border-2 border-warn bg-warn-soft px-4 py-3 text-sm text-warn">
          <b>QR de PRUEBAS (staging).</b> {origin.reason}. Estos QR apuntan a <code>{origin.origin}</code> y no sirven para imprimir.
          Configura <code>APP_URL=https://tu-dominio</code> cuando DAYFLOW esté publicada con HTTPS y vuelve a descargarlos.
        </p>
      )}

      <section className="mt-6 grid gap-4">
        {rows.length === 0 && (
          <form action={presetCampaignsAction} className="card text-center">
            <p className="muted mb-3">Aún no hay campañas.</p>
            <button className="btn">Crear campañas básicas (folleto, póster, Instagram, TikTok, colaboradores)</button>
          </form>
        )}
        {rows.map(({ c, url, svg, visits, signups }) => (
          <article key={c.id} className="card grid gap-4 md:grid-cols-[180px_1fr]">
            <div className="rounded-xl border border-line bg-white p-2" dangerouslySetInnerHTML={{ __html: svg }} aria-label={`QR de ${c.name}`} role="img" />
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2"><h2 className="h2">{c.name}</h2><span className="chip">{c.slug}</span>{!origin.production && <span className="chip bg-warn-soft text-warn">STAGING</span>}</div>
              <p className="break-all font-mono text-xs text-muted">{url}</p>
              <p className="text-sm">Visitas a /download: <b>{visits}</b> · Cuentas creadas: <b>{signups}</b></p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a className="btn-ghost" href={`/api/qr/${c.slug}?format=svg`}>SVG</a>
                <a className="btn-ghost" href={`/api/qr/${c.slug}?format=png`}>PNG 2048 px</a>
                <a className="btn-ghost" href={`/api/qr/${c.slug}?format=png-transparent`}>PNG transparente</a>
                <Link className="btn-ghost" href={`/admin/qr-codes/${c.slug}/print?f=a5`}>Folleto A5</Link>
                <Link className="btn-ghost" href={`/admin/qr-codes/${c.slug}/print?f=a4`}>Póster A4</Link>
                <Link className="btn-ghost" href={`/admin/qr-codes/${c.slug}/print?f=story`}>Story</Link>
                <Link className="btn-ghost" href={`/admin/qr-codes/${c.slug}/print?f=post`}>Post</Link>
              </div>
              <details className="text-sm"><summary className="cursor-pointer text-muted">Borrar campaña</summary>
                <form action={deleteCampaignAction} className="mt-2 flex gap-2"><input type="hidden" name="slug" value={c.slug} />
                  <input name="confirm" className="input w-40" placeholder="Escribe BORRAR" aria-label="Confirmación" /><button className="btn-danger">Borrar</button></form>
              </details>
            </div>
          </article>
        ))}
      </section>

      <section className="card mt-6">
        <h2 className="h2 mb-3">Nueva campaña</h2>
        <form action={createCampaignAction} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Nombre<input name="name" className="input mt-1" required maxLength={80} placeholder="Feria de enero" /></label>
          <label className="text-sm">Identificador<input name="slug" className="input mt-1" required pattern="[a-z0-9][a-z0-9_\-]{1,39}" placeholder="feria_enero" /></label>
          <label className="text-sm">Destino<select name="destination" className="input mt-1">{APPROVED_DESTINATIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="text-sm">utm_source<input name="source" className="input mt-1" required pattern="[a-z0-9_\-]{1,40}" placeholder="feria" /></label>
          <label className="text-sm">utm_medium<input name="medium" className="input mt-1" required pattern="[a-z0-9_\-]{1,40}" placeholder="print" /></label>
          <label className="text-sm">utm_campaign<input name="campaign" className="input mt-1" required pattern="[a-z0-9_\-]{1,40}" placeholder="dayflow_launch" /></label>
          <label className="text-sm">utm_content (opcional)<input name="content" className="input mt-1" pattern="[a-z0-9_\-]{1,40}" /></label>
          <div className="flex items-end"><button className="btn">Crear</button></div>
        </form>
        <p className="muted mt-3">Solo minúsculas, números, «_» y «-». No pongas datos personales en los parámetros.</p>
      </section>

      <p className="muted mt-6">Visitas sin campaña: {direct.v} · Cuentas sin campaña: {direct.s}</p>
    </main>
  );
}
