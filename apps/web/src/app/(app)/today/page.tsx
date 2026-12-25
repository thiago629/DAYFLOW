import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createTaskAction, toggleTaskAction, undoProposalAction } from "@/server/actions";
import { listTasks, listEvents, localToUtc } from "@/core/domain/planner";
import { listInventory } from "@/core/domain/inventory";
import { budgetSummaries, formatMoney } from "@/core/domain/budget";
import { listProposals, listUndoable } from "@/core/life-sync/engine";
import { SLOT_LABELS, type Slot } from "@/core/domain/meals";
import { addDays, todayISO } from "@/core/domain/common";
import { ProposalCard } from "@/components/ProposalCard";
import { Empty, ErrorBanner, Notice, ScopeSelect, ScopeTag, SectionHead, fmtDate, fmtTime } from "@/components/ui";
import { HeroScene, Icon } from "@/components/art";
import { InstallCard } from "@/components/InstallDayflow";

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
      <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2f6f5e] via-[#3a8670] to-[#5aa88a] p-5 text-white shadow-lg shadow-brand/20 md:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-white/10" />
        <HeroScene className="pointer-events-none absolute -bottom-2 -right-6 w-[58%] max-w-[380px] opacity-60 sm:right-0 sm:opacity-95 md:w-[48%]" />
        <div className="relative sm:max-w-[60%] md:max-w-[55%]">
          <p className="text-sm text-white/80 first-letter:uppercase">{fmtDate(data.today, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">{greet}, {data.profile.display_name}</h1>
          <ul className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium">
            <li className="rounded-full bg-white/15 px-2.5 py-1 backdrop-blur">{data.tasks.length} {data.tasks.length === 1 ? "tarea" : "tareas"}</li>
            <li className="rounded-full bg-white/15 px-2.5 py-1 backdrop-blur">{data.events.length} {data.events.length === 1 ? "evento" : "eventos"}</li>
            {data.expiring.length > 0 && <li className="rounded-full bg-[#ffd27a] px-2.5 py-1 text-[#6b4a00]">{data.expiring.length} caduca pronto</li>}
          </ul>
          <Link href="/assistant" className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-white px-3.5 py-2 text-sm font-medium text-brand shadow-sm transition hover:shadow-md">
            <Icon name="sparkle" className="size-4" /> Dile algo a DAYFLOW
          </Link>
        </div>
      </header>
      <ErrorBanner code={sp.e} />
      <InstallCard />
      {sp.undone && <Notice>Acción deshecha.</Notice>}
      {sp.verified && <Notice>Email confirmado.</Notice>}
      {sp.verifySent && <Notice>Te hemos enviado un nuevo enlace de confirmación.</Notice>}

      {data.proposals.length > 0 && (
        <section aria-labelledby="sync-h" className="card border-brand/30 bg-brand-soft/40">
          <SectionHead id="sync-h" title="Sugerencias pendientes" icon="sync" tone="brand" />
          <ul className="space-y-3">
            {data.proposals.map((p) => <ProposalCard key={p.id} p={p} back="/today" />)}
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
        <SectionHead id="tasks-h" title="Tareas de hoy" icon="tasks" tone="brand" href="/plan" linkLabel="Todas" />
        {data.tasks.length === 0 ? <Empty icon="check" tone="brand">Nada pendiente para hoy. ¡Día libre!</Empty> : (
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
          {data.households.length > 0 ? <div className="w-36 shrink-0"><ScopeSelect households={data.households} defaultValue="personal" /></div> : <ScopeSelect households={data.households} />}
          <button className="btn">Añadir</button>
        </form>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section aria-labelledby="ev-h" className="card">
          <SectionHead id="ev-h" title="Agenda" icon="calendar" tone="sky" href="/plan/calendar" linkLabel="Calendario" />
          {data.events.length === 0 ? <Empty icon="calendar" tone="sky">Sin eventos hoy.</Empty> : (
            <ul className="space-y-2">
              {data.events.map((e) => (
                <li key={e.id} className="flex gap-3 rounded-lg border-l-4 border-sky bg-sky-soft/60 px-3 py-2 text-sm">
                  <span className="w-24 shrink-0 tabular-nums text-muted">{fmtTime(e.starts_at, data.tz)}–{fmtTime(e.ends_at, data.tz)}</span>
                  <span className="flex-1">{e.title}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="meal-h" className="card">
          <SectionHead id="meal-h" title="Comidas" icon="meal" tone="peach" href="/plan/meals" linkLabel="Planes" />
          {meals.length === 0 ? <Empty icon="meal" tone="peach">Sin plan para hoy. <Link className="link" href="/plan/meals/new">Crear plan</Link></Empty> : (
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
          <SectionHead id="exp-h" title="Caduca pronto" icon="fridge" tone="rose" href="/home" linkLabel="Inventario" />
          {data.expiring.length === 0 ? <Empty icon="fridge" tone="rose">Nada caduca en los próximos 3 días.</Empty> : (
            <ul className="space-y-1 text-sm">
              {data.expiring.map((i) => (
                <li key={i.id} className="flex justify-between"><span>{i.name}</span>
                  <span className={i.days_to_expiry! < 0 ? "text-danger" : "text-warn"}>{i.days_to_expiry! < 0 ? "caducado" : i.days_to_expiry === 0 ? "hoy" : `en ${i.days_to_expiry} d`}</span></li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="bud-h" className="card">
          <SectionHead id="bud-h" title="Presupuesto" icon="wallet" tone="violet" href="/home/budget" linkLabel="Detalle" />
          {data.budgets.length === 0 ? <Empty icon="wallet" tone="violet">Sin presupuestos. <Link className="link" href="/home/budget">Crear uno</Link></Empty> : (
            <ul className="space-y-3">
              {data.budgets.map((b) => {
                const pct = b.amount_minor ? Math.min(100, Math.round((b.spent_minor / b.amount_minor) * 100)) : 0;
                return (
                  <li key={b.id}>
                    <div className="flex justify-between text-sm"><span>{b.name}</span><span className="tabular-nums">{formatMoney(b.spent_minor)} / {formatMoney(b.amount_minor)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-paper" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.name}: ${pct}% gastado`}>
                      <div className={`h-2 rounded-full ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-gradient-to-r from-violet to-[#9b87d9]"}`} style={{ width: `${pct}%` }} />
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
