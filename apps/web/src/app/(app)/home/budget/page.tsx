import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { addExpenseAction, createBudgetAction, deleteBudgetAction, deleteExpenseAction } from "@/server/actions";
import { EXPENSE_CATEGORIES, budgetSummaries, formatMoney, listExpenses } from "@/core/domain/budget";
import { getMealPlan } from "@/core/domain/meals";
import { todayISO } from "@/core/domain/common";
import { Empty, ErrorBanner, PageHeader, ScopeSelect, ScopeTag, SubNav, fmtDate } from "@/components/ui";
import { HOME_NAV } from "@/components/nav";

export const metadata = { title: "Presupuesto" };

export default async function BudgetPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    // Previsto: coste estimado de planes confirmados que empiezan en el periodo (por ámbito).
    const planned = new Map<string, number>();
    const plans = (await sql.query<{ id: string; household_id: string | null; owner_user_id: string | null }>(
      `select id, household_id, owner_user_id from public.meal_plans where status = 'confirmed' and start_date >= date_trunc('month', current_date)`)).rows;
    for (const p of plans) {
      const { estCostMinor } = await getMealPlan(sql, ctx, p.id);
      const key = p.household_id ?? `u:${p.owner_user_id}`;
      planned.set(key, (planned.get(key) ?? 0) + estCostMinor);
    }
    const [budgets, expenses] = await Promise.all([budgetSummaries(sql, ctx, b.tz, planned), listExpenses(sql, ctx)]);
    return { ...b, budgets, expenses, today: todayISO(b.tz) };
  });
  return (
    <>
      <PageHeader icon="home" tone="peach" title="Casa" subtitle="Lo que tienes, lo que gastas y quién vive contigo" />
      <SubNav items={HOME_NAV} active="/home/budget" />
      <ErrorBanner code={sp.e} />

      <section className="mb-5 space-y-3">
        {d.budgets.length === 0 ? <Empty icon="wallet" tone="violet">No hay presupuestos todavía.</Empty> : d.budgets.map((b) => {
          const pct = b.amount_minor ? Math.round((b.spent_minor / b.amount_minor) * 100) : 0;
          return (
            <div key={b.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div><p className="h2">{b.name}</p><p className="muted">{EXPENSE_CATEGORIES[b.category]} · {b.period === "weekly" ? "semanal" : "mensual"} · {fmtDate(b.from, { day: "numeric", month: "short" })}–{fmtDate(b.to, { day: "numeric", month: "short" })}</p></div>
                <ScopeTag householdId={b.household_id} households={d.households} />
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums">{formatMoney(b.spent_minor)} <span className="text-base font-normal text-muted">de {formatMoney(b.amount_minor)}</span></p>
              <div className="mt-2 h-2.5 rounded-full bg-paper" role="progressbar" aria-valuenow={Math.min(pct, 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% gastado`}>
                <div className={`h-2.5 rounded-full ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-brand"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
              <p className="mt-2 text-sm text-muted">
                Queda {formatMoney(Math.max(0, b.amount_minor - b.spent_minor))}
                {b.planned_minor > 0 && <> · Previsto por planes de comida (estimación): {formatMoney(b.planned_minor)}</>}
              </p>
              <form action={deleteBudgetAction} className="mt-2"><input type="hidden" name="id" value={b.id} /><button className="text-xs text-muted underline hover:text-danger">Eliminar presupuesto</button></form>
            </div>
          );
        })}
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <form action={addExpenseAction} className="card space-y-3">
          <h2 className="h2">Registrar gasto</h2>
          <input type="hidden" name="back" value="/home/budget" />
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="x-amount">Importe (€)</label><input id="x-amount" name="amount" inputMode="decimal" className="input" required placeholder="43,10" /></div>
            <div><label className="label" htmlFor="x-date">Fecha</label><input id="x-date" name="occurredOn" type="date" className="input" defaultValue={d.today} required /></div>
          </div>
          <div><label className="label" htmlFor="x-cat">Categoría</label><select id="x-cat" name="category" className="input">{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label" htmlFor="x-merchant">Comercio (opcional)</label><input id="x-merchant" name="merchant" className="input" maxLength={80} /></div>
          <div><label className="label">De</label><ScopeSelect households={d.households} /></div>
          <button className="btn">Guardar gasto</button>
        </form>
        <form action={createBudgetAction} className="card space-y-3">
          <h2 className="h2">Nuevo presupuesto</h2>
          <div><label className="label" htmlFor="b-name">Nombre</label><input id="b-name" name="name" className="input" required maxLength={60} defaultValue="Comida" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="b-amount">Importe (€)</label><input id="b-amount" name="amount" inputMode="decimal" className="input" required placeholder="400" /></div>
            <div><label className="label" htmlFor="b-period">Periodo</label><select id="b-period" name="period" className="input"><option value="monthly">Mensual</option><option value="weekly">Semanal</option></select></div>
          </div>
          <div><label className="label" htmlFor="b-cat">Categoría</label><select id="b-cat" name="category" className="input">{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">De</label><ScopeSelect households={d.households} /></div>
          <button className="btn">Crear presupuesto</button>
        </form>
      </div>

      <section className="card mt-5">
        <h2 className="h2 mb-3">Últimos gastos</h2>
        {d.expenses.length === 0 ? <Empty icon="wallet" tone="violet">Sin gastos registrados.</Empty> : (
          <ul className="divide-y divide-line">
            {d.expenses.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-20 shrink-0 text-muted">{fmtDate(x.occurred_on, { day: "numeric", month: "short" })}</span>
                <span className="flex-1">{x.merchant ?? EXPENSE_CATEGORIES[x.category]}<span className="text-muted"> · {EXPENSE_CATEGORIES[x.category]}</span></span>
                <span className="tabular-nums font-medium">{formatMoney(x.amount_minor)}</span>
                <form action={deleteExpenseAction}><input type="hidden" name="id" value={x.id} /><button aria-label="Eliminar gasto" className="px-2 text-muted hover:text-danger">×</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-4 text-xs text-muted">DAYFLOW no da asesoramiento financiero: muestra lo que registras y estimaciones orientativas.</p>
    </>
  );
}
