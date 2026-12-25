import Link from "next/link";
import { notFound } from "next/navigation";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { archiveMealPlanAction, confirmMealPlanAction, swapMealAction } from "@/server/actions";
import { ALLERGEN_DISCLAIMER, SLOT_LABELS, excludedAllergens, filterSafe, getMealPlan, planRequirements, recipeCatalog } from "@/core/domain/meals";
import { listAllergens } from "@/core/domain/profile";
import { formatMoney } from "@/core/domain/budget";
import { ErrorBanner, Notice, PageHeader, ScopeTag, fmtDate } from "@/components/ui";
import { DomainError } from "@/core/errors";

export const metadata = { title: "Plan de comidas" };

export default async function MealPlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    let p;
    try { p = await getMealPlan(sql, ctx, id); } catch (e) { if (e instanceof DomainError || e instanceof Error) return null; throw e; }
    const excluded = await excludedAllergens(sql, ctx, p.plan.household_id);
    const safe = filterSafe(await recipeCatalog(sql), excluded);
    const reqs = await planRequirements(sql, id);
    const list = (await sql.query<{ id: string }>(`select id from public.lists where linked_plan_id = $1 and status = 'active' limit 1`, [id])).rows[0];
    const allergenNames = Object.fromEntries((await listAllergens(sql)).map((a) => [a.code, a.name_es]));
    return { ...b, ...p, excluded, safe, reqs, listId: list?.id ?? null, allergenNames };
  });
  if (!d) notFound();
  const byDate = new Map<string, typeof d.items>();
  for (const it of d.items) byDate.set(it.date, [...(byDate.get(it.date) ?? []), it]);
  const toBuy = d.reqs.filter((r) => r.to_buy > 0);
  const confirmed = d.plan.status === "confirmed";
  return (
    <>
      <PageHeader title={d.plan.name} subtitle={`${fmtDate(d.plan.start_date)} · ${d.plan.days} días · ${d.plan.adults} adultos${d.plan.children ? `, ${d.plan.children} niños` : ""}`}
        action={<ScopeTag householdId={d.plan.household_id} households={d.households} />} />
      <ErrorBanner code={sp.e === "BUSINESS_RULE" ? undefined : sp.e} />
      {sp.e === "BUSINESS_RULE" && <Notice tone="warn">Esa receta contiene un alérgeno registrado y no se puede usar en este plan.</Notice>}
      {sp.confirmed && <Notice>Plan confirmado. LIFE SYNC ha preparado la lista de la compra con lo que falta según tu inventario.</Notice>}

      <div className="mb-5 grid gap-3 md:grid-cols-3">
        <div className="card"><p className="muted">Coste estimado</p><p className="text-xl font-semibold tabular-nums">{formatMoney(d.estCostMinor)}</p>
          {d.plan.budget_minor != null && <p className={`text-xs ${d.estCostMinor > d.plan.budget_minor ? "text-danger" : "text-muted"}`}>Presupuesto {formatMoney(d.plan.budget_minor)}</p>}</div>
        <div className="card"><p className="muted">Alérgenos excluidos</p><p className="text-sm font-medium">{d.excluded.length ? d.excluded.map((c) => d.allergenNames[c] ?? c).join(", ") : "Ninguno registrado"}</p></div>
        <div className="card"><p className="muted">Por comprar</p><p className="text-xl font-semibold">{toBuy.length} productos</p></div>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {!confirmed && <form action={confirmMealPlanAction}><input type="hidden" name="planId" value={id} /><button className="btn">Confirmar plan y generar compra</button></form>}
        {d.listId && <Link className="btn-ghost" href={`/lists/${d.listId}`}>Ver lista de la compra</Link>}
        <form action={archiveMealPlanAction}><input type="hidden" name="planId" value={id} /><button className="btn-ghost">Archivar</button></form>
      </div>

      <div className="space-y-3">
        {[...byDate.entries()].map(([date, items]) => (
          <section key={date} className="card">
            <h2 className="mb-2 text-sm font-semibold first-letter:uppercase">{fmtDate(date, { weekday: "long", day: "numeric", month: "short" })}</h2>
            <ul className="space-y-2">
              {items.map((it) => (
                <li key={it.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-20 shrink-0 text-muted">{SLOT_LABELS[it.slot]}</span>
                  <span className="min-w-0 flex-1">{it.title} <span className="text-xs text-muted">· {it.prep_min} min</span>
                    {it.partial_data && <span className="ml-1 chip bg-warn-soft text-warn" title="Algún ingrediente procesado puede variar según marca">verificar etiquetas</span>}</span>
                  <form action={swapMealAction} className="flex gap-1">
                    <input type="hidden" name="planId" value={id} /><input type="hidden" name="itemId" value={it.id} />
                    <select name="recipeId" defaultValue={it.recipe_id} className="input w-auto py-1 text-sm" aria-label={`Cambiar receta de ${SLOT_LABELS[it.slot]}`}>
                      {d.safe.filter((r) => r.meal_types.includes(it.slot)).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
                    </select>
                    <button className="btn-ghost py-1">Cambiar</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="card mt-5">
        <h2 className="h2 mb-3">Ingredientes necesarios</h2>
        <table className="w-full text-sm">
          <thead className="text-left text-muted"><tr><th className="py-1 font-medium">Ingrediente</th><th className="font-medium text-right">Necesario</th><th className="font-medium text-right">En casa</th><th className="font-medium text-right">Comprar</th></tr></thead>
          <tbody className="divide-y divide-line">
            {d.reqs.map((r) => (
              <tr key={`${r.ingredient_id}-${r.unit}`}><td className="py-1.5">{r.name}</td><td className="text-right tabular-nums">{r.required} {r.unit}</td>
                <td className="text-right tabular-nums text-muted">{r.in_stock || "—"}</td><td className={`text-right tabular-nums ${r.to_buy > 0 ? "font-medium" : "text-muted"}`}>{r.to_buy > 0 ? `${r.to_buy} ${r.unit}` : "✓"}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted">Solo se descuenta el inventario con cantidad confirmada. {ALLERGEN_DISCLAIMER}</p>
      </section>
    </>
  );
}
