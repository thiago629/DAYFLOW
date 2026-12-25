import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { listMealPlans } from "@/core/domain/meals";
import { Empty, ErrorBanner, PageHeader, ScopeTag, SubNav, fmtDate } from "@/components/ui";
import { PLAN_NAV } from "@/components/nav";

export const metadata = { title: "Comidas" };

export default async function MealsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => ({ ...(await base(sql, ctx)), plans: await listMealPlans(sql, ctx) }));
  return (
    <>
      <PageHeader icon="calendar" tone="brand" title="Plan" subtitle="Tareas, agenda y comidas" action={<Link href="/plan/meals/new" className="btn">Nuevo plan</Link>} />
      <SubNav items={PLAN_NAV} active="/plan/meals" />
      <ErrorBanner code={sp.e} />
      {d.plans.length === 0 ? (
        <Empty icon="meal" tone="peach">Aún no tienes planes de comidas. <Link className="link" href="/plan/meals/new">Crea el primero</Link>: respeta las alergias registradas y genera la lista de la compra.</Empty>
      ) : (
        <ul className="space-y-3">
          {d.plans.map((p) => (
            <li key={p.id}>
              <Link href={`/plan/meals/${p.id}`} className="card flex items-center justify-between hover:border-brand/40">
                <span><span className="h2 block">{p.name}</span><span className="muted">{fmtDate(p.start_date)} · {p.days} días</span></span>
                <span className="flex items-center gap-2"><ScopeTag householdId={p.household_id} households={d.households} />
                  <span className={`chip ${p.status === "confirmed" ? "bg-brand text-white" : ""}`}>{p.status === "confirmed" ? "Confirmado" : "Borrador"}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
