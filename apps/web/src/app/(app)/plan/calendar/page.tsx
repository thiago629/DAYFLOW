import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createEventAction, deleteEventAction } from "@/server/actions";
import { listEvents, localToUtc } from "@/core/domain/planner";
import { addDays, todayISO } from "@/core/domain/common";
import { Empty, ErrorBanner, PageHeader, ScopeSelect, ScopeTag, SubNav, fmtDate, fmtTime } from "@/components/ui";
import { PLAN_NAV } from "@/components/nav";

export const metadata = { title: "Calendario" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const today = todayISO(b.tz);
    const start = /^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? sp.week! : today;
    const dow = (new Date(`${start}T12:00:00Z`).getUTCDay() + 6) % 7;
    const monday = addDays(start, -dow);
    const events = await listEvents(sql, ctx, localToUtc(`${monday}T00:00`, b.tz), localToUtc(`${addDays(monday, 7)}T00:00`, b.tz));
    return { ...b, today, monday, events };
  });
  const days = Array.from({ length: 7 }, (_, i) => addDays(d.monday, i));
  const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: d.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return (
    <>
      <PageHeader icon="calendar" tone="brand" title="Plan" subtitle="Tareas, agenda y comidas" />
      <SubNav items={PLAN_NAV} active="/plan/calendar" />
      <ErrorBanner code={sp.e} />
      <div className="mb-4 flex items-center justify-between">
        <Link className="btn-ghost" href={`/plan/calendar?week=${addDays(d.monday, -7)}`}>← Anterior</Link>
        <p className="text-sm font-medium">Semana del {fmtDate(d.monday, { day: "numeric", month: "long" })}</p>
        <Link className="btn-ghost" href={`/plan/calendar?week=${addDays(d.monday, 7)}`}>Siguiente →</Link>
      </div>
      <div className="mb-5 space-y-3">
        {days.map((day) => {
          const evs = d.events.filter((e) => dayOf(e.starts_at) === day);
          return (
            <section key={day} className={`card ${day === d.today ? "border-brand/40" : ""}`} aria-label={fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}>
              <h2 className={`mb-2 text-sm font-semibold first-letter:uppercase ${day === d.today ? "text-brand" : ""}`}>{fmtDate(day, { weekday: "long", day: "numeric" })}{day === d.today && " · hoy"}</h2>
              {evs.length === 0 ? <p className="text-sm text-muted">—</p> : (
                <ul className="space-y-1.5">
                  {evs.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 text-sm">
                      <span className="w-24 shrink-0 tabular-nums text-muted">{fmtTime(e.starts_at, d.tz)}–{fmtTime(e.ends_at, d.tz)}</span>
                      <span className="flex-1">{e.title}{e.location && <span className="text-muted"> · {e.location}</span>}</span>
                      <ScopeTag householdId={e.household_id} households={d.households} />
                      <form action={deleteEventAction}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={`/plan/calendar?week=${d.monday}`} />
                        <button aria-label={`Eliminar ${e.title}`} className="px-2 text-muted hover:text-danger">×</button></form>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <form action={createEventAction} className="card grid gap-3 md:grid-cols-2">
        <h2 className="h2 md:col-span-2">Nuevo evento</h2>
        <input type="hidden" name="back" value={`/plan/calendar?week=${d.monday}`} />
        <div className="md:col-span-2"><label className="label" htmlFor="e-title">Título</label><input id="e-title" name="title" className="input" required maxLength={120} /></div>
        <div><label className="label" htmlFor="e-start">Inicio</label><input id="e-start" name="start" type="datetime-local" className="input" required defaultValue={`${d.today}T10:00`} /></div>
        <div><label className="label" htmlFor="e-end">Fin</label><input id="e-end" name="end" type="datetime-local" className="input" required defaultValue={`${d.today}T11:00`} /></div>
        <div><label className="label" htmlFor="e-loc">Lugar (opcional)</label><input id="e-loc" name="location" className="input" maxLength={120} /></div>
        <div><label className="label">Para</label><ScopeSelect households={d.households} defaultValue="personal" /></div>
        <p className="muted md:col-span-2">Si el evento se solapa con otro, LIFE SYNC te propondrá moverlo en la pantalla Hoy.</p>
        <div className="md:col-span-2"><button className="btn">Guardar evento</button></div>
      </form>
      {d.events.length === 0 && <div className="mt-4"><Empty icon="calendar" tone="sky">Esta semana no tiene eventos.</Empty></div>}
    </>
  );
}
