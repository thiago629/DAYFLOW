import Link from "next/link";
import { requireUser } from "@/server/session";
import { aiConfigured, AI_MODEL } from "@/core/ai/gateway";
import { DaySummary } from "@/components/DaySummary";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Asistente" };

export default async function AssistantPage() {
  await requireUser();
  const on = aiConfigured();
  return (
    <>
      <Link href="/profile" className="link text-sm">← Perfil</Link>
      <PageHeader title="Asistente IA" subtitle="Resúmenes y sugerencias a partir de tus propios datos." />
      {on ? (
        <section className="card space-y-3">
          <p className="text-sm">El asistente envía al proveedor de IA (Anthropic, modelo {AI_MODEL}) solo los títulos y horas de tus tareas y eventos de hoy. Nunca envía alergias ni datos de otras personas.</p>
          <DaySummary />
        </section>
      ) : (
        <section className="card space-y-2">
          <p className="h2">No configurado</p>
          <p className="text-sm text-muted">Esta instalación no tiene una clave de proveedor de IA. Todo DAYFLOW funciona sin IA: los planes de comida, las listas y LIFE SYNC usan reglas deterministas.</p>
          <p className="text-sm text-muted">Para activarlo, quien administre el servidor debe definir <code className="rounded bg-paper px-1">ANTHROPIC_API_KEY</code> en <code className="rounded bg-paper px-1">apps/web/.env.local</code> y reiniciar.</p>
        </section>
      )}
    </>
  );
}
