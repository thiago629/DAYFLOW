import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createTaskAction, deleteTaskAction, toggleTaskAction } from "@/server/actions";
import { listTasks } from "@/core/domain/planner";
import { todayISO } from "@/core/domain/common";
import { Empty, ErrorBanner, PageHeader, ScopeSelect, ScopeTag, SubNav, fmtDate } from "@/components/ui";
import { PLAN_NAV } from "@/components/nav";

export const metadata = { title: "Tareas" };
const PRIORITY = { 1: "Urgente", 2: "Alta", 3: "Normal", 4: "Baja" } as Record<number, string>;

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const [open, done] = await Promise.all([listTasks(sql, ctx, { status: "open" }), listTasks(sql, ctx, { status: "done", limit: 15 })]);
    const members = (await sql.query<{ user_id: string; display_name: string; household_id: string }>(
      `select m.user_id, p.display_name, m.household_id from public.household_memberships m join public.profiles p on p.id = m.user_id where m.status = 'active'`)).rows;
    return { ...b, open, done, members, today: todayISO(b.tz) };
  });
  return (
    <>
      <PageHeader icon="calendar" tone="brand" title="Plan" subtitle="Tareas, agenda y comidas" />
      <SubNav items={PLAN_NAV} active="/plan" />
      <ErrorBanner code={sp.e} />
      <form action={createTaskAction} className="card mb-5 grid gap-3 md:grid-cols-6">
        <input type="hidden" name="back" value="/plan" />
        <div className="md:col-span-6"><label className="label" htmlFor="t-title">Nueva tarea</label><input id="t-title" name="title" className="input" required maxLength={120} placeholder="¿Qué hay que hacer?" /></div>
        <div className="md:col-span-2"><label className="label" htmlFor="t-scope">Para</label><ScopeSelect households={d.households} defaultValue="personal" /></div>
        <div className="md:col-span-2"><label className="label" htmlFor="t-due">Fecha</label><input id="t-due" name="dueDate" type="date" className="input" /></div>
        <div className="md:col-span-2"><label className="label" htmlFor="t-pri">Prioridad</label>
          <select id="t-pri" name="priority" defaultValue="3" className="input">{[1, 2, 3, 4].map((p) => <option key={p} value={p}>{PRIORITY[p]}</option>)}</select></div>
        {d.households.length > 0 && (
          <div className="md:col-span-3"><label className="label" htmlFor="t-assign">Asignar a (solo tareas del hogar)</label>
            <select id="t-assign" name="assignedTo" className="input" defaultValue="">
              <option value="">Sin asignar</option>
              {d.members.map((m) => <option key={`${m.household_id}-${m.user_id}`} value={m.user_id}>{m.display_name} · {d.households.find((h) => h.id === m.household_id)?.name}</option>)}
            </select></div>
        )}
        <div className="flex items-end md:col-span-3"><button className="btn w-full md:w-auto">Añadir tarea</button></div>
      </form>

      <section className="card">
        <h2 className="h2 mb-3">Pendientes ({d.open.length})</h2>
        {d.open.length === 0 ? <Empty icon="check" tone="brand">No tienes tareas pendientes.</Empty> : (
          <ul className="divide-y divide-line">
            {d.open.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <form action={toggleTaskAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value="1" />
                  <button aria-label={`Completar ${t.title}`} className="size-6 rounded-full border-2 border-line hover:border-brand" /></form>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px]">{t.title}</p>
                  <p className="text-xs text-muted">
                    {t.due_date ? <span className={t.due_date < d.today ? "text-danger" : ""}>{fmtDate(t.due_date)}</span> : "Sin fecha"}
                    {t.priority <= 2 && <> · <span className="text-warn">{PRIORITY[t.priority]}</span></>}
                    {t.assignee_name && <> · {t.assignee_name}</>}
                  </p>
                </div>
                <ScopeTag householdId={t.household_id} households={d.households} />
                <form action={deleteTaskAction}><input type="hidden" name="id" value={t.id} /><button aria-label={`Eliminar ${t.title}`} className="px-2 text-muted hover:text-danger">×</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {d.done.length > 0 && (
        <section className="card mt-5">
          <h2 className="h2 mb-3">Completadas recientemente</h2>
          <ul className="divide-y divide-line">
            {d.done.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2 text-muted">
                <form action={toggleTaskAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value="0" />
                  <button aria-label={`Reabrir ${t.title}`} className="flex size-6 items-center justify-center rounded-full bg-brand text-xs text-white">✓</button></form>
                <span className="flex-1 line-through">{t.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
