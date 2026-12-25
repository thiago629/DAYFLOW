import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createTaskAction, decideProposalAction, toggleTaskAction, undoProposalAction } from "@/server/actions";
import { listTasks, listEvents, localToUtc } from "@/core/domain/planner";
import { listInventory } from "@/core/domain/inventory";
import { budgetSummaries, formatMoney } from "@/core/domain/budget";
import { listProposals, listUndoable } from "@/core/life-sync/engine";
import { SLOT_LABELS, type Slot } from "@/core/domain/meals";
import { addDays, todayISO } from "@/core/domain/common";
import { Empty, ErrorBanner, Notice, ScopeSelect, ScopeTag, fmtDate, fmtTime } from "@/components/ui";

export const metadata = { title: "Hoy" };

export default async function TodayPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const data = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const today = todayISO(b.tz);
    const from = localToUtc(`${today}T00:00`, b.tz);
    const to = localToUtc(`${addDays(today, 1)}T00:00`, b.tz);
    const [tasks, events, inventory, proposals, budgets, meals, undoable] = await Promise.all([
      listTasks(sql, ctx, { status: "open", dueUntil: today }),
      listEvents(sql, ctx, from, to),
      listInventory(sql, ctx),
      listProposals(sql),
      budgetSummaries(sql, ctx, b.tz),
      sql.query<{ slot: Slot; title: string; plan_id: string; status: string }>(
        `select pi.slot, r.title, p.id as plan_id, p.status from public.meal_plan_items pi
         join public.meal_plans p on p.id = pi.plan_id join public.recipes r on r.id = pi.recipe_id
         where pi.date = $1 and p.status in ('draft','confirmed')
         order by p.status = 'confirmed' desc, array_position(array['breakfast','lunch','snack','dinner'], pi.slot)`, [today]),
      listUndoable(sql),
    ]);
    const expiring = inventory.filter((i) => i.days_to_expiry !== null && i.days_to_expiry <= 3);
    return { ...b, today, tasks, events, expiring, proposals, budgets, meals: meals.rows, undoable };
  });

  const hour = Number(new Intl.DateTimeFormat("es-ES", { hour: "numeric", hourCycle: "h23", timeZone: data.tz }).format(new Date()));
  const greet = hour < 13 ? "Buenos días" : hour < 20 ? "Buenas tardes" : "Buenas noches";
  const seenSlots = new Set<string>();
  const meals = data.meals.filter((m) => (seenSlots.has(m.slot) ? false : (seenSlots.add(m.slot), true)));

  return (
    <div className="space-y-5">
      <header>
        <p className="muted first-letter:uppercase">{fmtDate(data.today, { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="h1">{greet}, {data.profile.display_name}</h1>
      </header>
      <ErrorBanner code={sp.e} />
      {sp.undone && <Notice>Acción deshecha.</Notice>}

      {data.proposals.length > 0 && (
        <section aria-labelledby="sync-h" className="card border-brand/30 bg-brand-soft/40">
          <h2 id="sync-h" className="h2 mb-3">Sugerencias de LIFE SYNC</h2>
          <ul className="space-y-3">
            {data.proposals.map((p) => (
              <li key={p.id} className="rounded-xl bg-white p-3">
                <p className="text-sm">{p.summary}</p>
                <div className="mt-2 flex gap-2">
                  <form action={decideProposalAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="accept" value="1" /><input type="hidden" name="back" value="/today" /><button className="btn py-1.5 text-sm">Aceptar</button></form>
                  <form action={decideProposalAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="accept" value="0" /><input type="hidden" name="back" value="/today" /><button className="btn-ghost">Descartar</button></form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.undoable.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium">Acciones recientes de LIFE SYNC ({data.undoable.length})</summary>
          <ul className="mt-3 space-y-2">
            {data.undoable.map((u) => (
              <li key={u.id} className="flex items-center gap-3 text-sm">
                <span className="flex-1 text-muted">{u.summary}</span>
                <form action={undoProposalAction}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="back" value="/today" /><button className="btn-ghost py-1">Deshacer</button></form>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Se puede deshacer durante 24 horas si no has vuelto a cambiar lo mismo a mano.</p>
        </details>
      )}

      <section aria-labelledby="tasks-h" className="card">
        <div className="mb-3 flex items-center justify-between"><h2 id="tasks-h" className="h2">Tareas de hoy</h2><Link href="/plan" className="link text-sm">Todas</Link></div>
        {data.tasks.length === 0 ? <Empty>Nada pendiente para hoy.</Empty> : (
          <ul className="divide-y divide-line">
            {data.tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2">
                <form action={toggleTaskAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value="1" /><input type="hidden" name="back" value="/today" />
                  <button aria-label={`Completar ${t.title}`} className="size-6 rounded-full border-2 border-line hover:border-brand" /></form>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px]">{t.title}</p>
                  <p className="text-xs text-muted">
                    {t.due_date && t.due_date < data.today ? <span className="text-danger">Vencida · {fmtDate(t.due_date)}</span> : "Hoy"}
                    {t.assignee_name && <> · {t.assignee_name}</>}
                  </p>
                </div>
                <ScopeTag householdId={t.household_id} households={data.households} />
              </li>
            ))}
          </ul>
        )}
        <form action={createTaskAction} className="mt-3 flex gap-2">
          <input type="hidden" name="dueDate" value={data.today} /><input type="hidden" name="back" value="/today" />
          <input name="title" className="input" placeholder="Añadir tarea para hoy" required maxLength={120} aria-label="Nueva tarea" />
          <div className="w-36 shrink-0"><ScopeSelect households={data.households} defaultValue="personal" /></div>
          <button className="btn">Añadir</button>
        </form>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section aria-labelledby="ev-h" className="card">
          <div className="mb-3 flex items-center justify-between"><h2 id="ev-h" className="h2">Agenda</h2><Link href="/plan/calendar" className="link text-sm">Calendario</Link></div>
          {data.events.length === 0 ? <Empty>Sin eventos hoy.</Empty> : (
            <ul className="space-y-2">
              {data.events.map((e) => (
                <li key={e.id} className="flex gap-3 text-sm">
                  <span className="w-24 shrink-0 tabular-nums text-muted">{fmtTime(e.starts_at, data.tz)}–{fmtTime(e.ends_at, data.tz)}</span>
                  <span className="flex-1">{e.title}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="meal-h" className="card">
          <div className="mb-3 flex items-center justify-between"><h2 id="meal-h" className="h2">Comidas</h2><Link href="/plan/meals" className="link text-sm">Planes</Link></div>
          {meals.length === 0 ? <Empty>Sin plan para hoy. <Link className="link" href="/plan/meals/new">Crear plan</Link></Empty> : (
            <ul className="space-y-2 text-sm">
              {meals.map((m) => (
                <li key={m.slot} className="flex gap-3"><span className="w-20 shrink-0 text-muted">{SLOT_LABELS[m.slot]}</span>
                  <Link href={`/plan/meals/${m.plan_id}`} className="flex-1 hover:underline">{m.title}</Link>
                  {m.status === "draft" && <span className="chip">borrador</span>}</li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="exp-h" className="card">
          <div className="mb-3 flex items-center justify-between"><h2 id="exp-h" className="h2">Caduca pronto</h2><Link href="/home" className="link text-sm">Inventario</Link></div>
          {data.expiring.length === 0 ? <Empty>Nada caduca en los próximos 3 días.</Empty> : (
            <ul className="space-y-1 text-sm">
              {data.expiring.map((i) => (
                <li key={i.id} className="flex justify-between"><span>{i.name}</span>
                  <span className={i.days_to_expiry! < 0 ? "text-danger" : "text-warn"}>{i.days_to_expiry! < 0 ? "caducado" : i.days_to_expiry === 0 ? "hoy" : `en ${i.days_to_expiry} d`}</span></li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="bud-h" className="card">
          <div className="mb-3 flex items-center justify-between"><h2 id="bud-h" className="h2">Presupuesto</h2><Link href="/home/budget" className="link text-sm">Detalle</Link></div>
          {data.budgets.length === 0 ? <Empty>Sin presupuestos. <Link className="link" href="/home/budget">Crear uno</Link></Empty> : (
            <ul className="space-y-3">
              {data.budgets.map((b) => {
                const pct = b.amount_minor ? Math.min(100, Math.round((b.spent_minor / b.amount_minor) * 100)) : 0;
                return (
                  <li key={b.id}>
                    <div className="flex justify-between text-sm"><span>{b.name}</span><span className="tabular-nums">{formatMoney(b.spent_minor)} / {formatMoney(b.amount_minor)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-paper" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.name}: ${pct}% gastado`}>
                      <div className={`h-2 rounded-full ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-brand"}`} style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
