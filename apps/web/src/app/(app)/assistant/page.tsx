import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { aiConfigured, AI_MODEL } from "@/core/ai/gateway";
import { listProposals } from "@/core/life-sync/engine";
import { DaySummary } from "@/components/DaySummary";
import { JustTellForm, ScanForm } from "@/components/AssistantForms";
import { ProposalCard } from "@/components/ProposalCard";
import { ErrorBanner, PageHeader } from "@/components/ui";

export const metadata = { title: "Asistente" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const proposals = (await listProposals(sql)).filter((p) => p.rule_code?.startsWith("assistant."));
    return { ...b, proposals };
  });
  const on = aiConfigured();
  return (
    <>
      <Link href="/today" className="link text-sm">← Hoy</Link>
      <PageHeader icon="sparkle" tone="violet" title="Asistente IA" subtitle="Dile a DAYFLOW lo que necesitas o enséñale una foto. Tú decides qué se guarda." />
      <ErrorBanner code={sp.e} />
      {!on ? (
        <section className="card space-y-2">
          <p className="h2">No configurado</p>
          <p className="text-sm text-muted">Esta instalación no tiene una clave de proveedor de IA. Todo DAYFLOW funciona sin IA: los planes de comida, las listas y LIFE SYNC usan reglas deterministas.</p>
          <p className="text-sm text-muted">Para activarlo, quien administre el servidor debe definir <code className="rounded bg-paper px-1">ANTHROPIC_API_KEY</code> en <code className="rounded bg-paper px-1">apps/web/.env.local</code> y reiniciar.</p>
        </section>
      ) : (
        <div className="space-y-5">
          {d.proposals.length > 0 && (
            <section className="card border-brand/30 bg-brand-soft/40">
              <h2 className="h2 mb-3">Propuestas por revisar</h2>
              <ul className="space-y-3">{d.proposals.map((p) => <ProposalCard key={p.id} p={p} back="/assistant" />)}</ul>
            </section>
          )}
          <section className="card">
            <h2 className="h2 mb-3">Just tell DAYFLOW</h2>
            <JustTellForm households={d.households} />
          </section>
          <section className="card">
            <h2 className="h2 mb-3">Escanear despensa o ticket</h2>
            <ScanForm households={d.households} />
          </section>
          <section className="card space-y-3">
            <h2 className="h2">Resumen del día</h2>
            <DaySummary />
          </section>
          <p className="muted">Proveedor: Anthropic (modelo {AI_MODEL}). Se envía solo lo necesario: tu mensaje o tu foto, la fecha y tu zona horaria; para el resumen, títulos y horas de hoy. Nunca alergias ni datos de otras personas. Las respuestas pueden contener errores: nada se guarda sin que lo aceptes, y puedes deshacerlo durante 24 h.</p>
        </div>
      )}
    </>
  );
}
