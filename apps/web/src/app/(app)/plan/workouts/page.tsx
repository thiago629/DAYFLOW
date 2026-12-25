import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createWorkoutPlanAction, scheduleWorkoutAction } from "@/server/actions";
import { listPlans, listSessions, progress, weeklyStats } from "@/core/domain/workouts";
import { localToUtc } from "@/core/domain/planner";
import { addDays, todayISO } from "@/core/domain/common";
import { Empty, ErrorBanner, PageHeader, SubNav, fmtDate, fmtTime } from "@/components/ui";
import { PLAN_NAV } from "@/components/nav";

export const metadata = { title: "Entreno" };
const STATUS: Record<string, string> = { scheduled: "Programado", done: "Hecho", skipped: "Saltado" };

export default async function WorkoutsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const today = todayISO(b.tz);
    const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
    const monday = addDays(today, -dow);
    const nowUtc = localToUtc(`${today}T00:00`, b.tz);
    const [plans, upcoming, history, best, week] = await Promise.all([
      listPlans(sql),
      listSessions(sql, { status: "scheduled", fromUtc: nowUtc, limit: 10 }),
      listSessions(sql, { status: "done", limit: 8 }),
      progress(sql, 8),
      weeklyStats(sql, localToUtc(`${monday}T00:00`, b.tz)),
    ]);
    const overdue = await listSessions(sql, { status: "scheduled", toUtc: nowUtc, limit: 5 });
    return { ...b, today, plans, upcoming, overdue, history, best, week };
  });
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: d.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return (
    <>
      <PageHeader icon="calendar" tone="brand" title="Plan" subtitle="Tareas, agenda, comidas y entreno" />
      <SubNav items={PLAN_NAV} active="/plan/workouts" />
      <ErrorBanner code={sp.e} />

      <section className="card mb-5 grid grid-cols-3 gap-3 text-center" aria-label="Esta semana">
        <div><p className="text-2xl font-semibold tabular-nums">{d.week.done}</p><p className="muted">hechos</p></div>
        <div><p className="text-2xl font-semibold tabular-nums">{d.week.scheduled}</p><p className="muted">pendientes</p></div>
        <div><p className="text-2xl font-semibold tabular-nums">{d.week.minutes}</p><p className="muted">minutos</p></div>
      </section>

      {d.overdue.length > 0 && (
        <section className="card mb-5 border-warn/40">
          <h2 className="h2 mb-2">Sin cerrar</h2>
          <ul className="space-y-1 text-sm">
            {d.overdue.map((s) => <li key={s.id}><Link className="link" href={`/plan/workouts/session/${s.id}`}>{s.title}</Link> <span className="text-muted">· {fmtDate(day(s.starts_at))}</span></li>)}
          </ul>
        </section>
      )}

      <section className="card mb-5">
        <h2 className="h2 mb-3">Próximos entrenos</h2>
        {d.upcoming.length === 0 ? <Empty icon="dumbbell" tone="brand">No tienes entrenos programados.</Empty> : (
          <ul className="divide-y divide-line">
            {d.upcoming.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-32 shrink-0 text-muted first-letter:uppercase">{fmtDate(day(s.starts_at))} · {fmtTime(s.starts_at, d.tz)}</span>
                <Link className="flex-1 font-medium hover:underline" href={`/plan/workouts/session/${s.id}`}>{s.title}</Link>
                <span className="text-muted">{s.duration_min} min</span>
              </li>
            ))}
          </ul>
        )}
        <form action={scheduleWorkoutAction} className="mt-4 grid gap-3 border-t border-line pt-4 md:grid-cols-2">
          <h3 className="font-medium md:col-span-2">Programar entreno</h3>
          <div><label className="label" htmlFor="w-plan">Rutina</label>
            <select id="w-plan" name="planId" className="input"><option value="">Sin rutina (libre)</option>{d.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label className="label" htmlFor="w-title">Título (opcional si eliges rutina)</label><input id="w-title" name="title" className="input" maxLength={80} placeholder="p. ej. Correr 5 km" /></div>
          <div><label className="label" htmlFor="w-start">Cuándo</label><input id="w-start" name="start" type="datetime-local" className="input" required defaultValue={`${addDays(d.today, 1)}T18:00`} /></div>
          <div><label className="label" htmlFor="w-dur">Duración (min)</label><input id="w-dur" name="durationMin" type="number" min={5} max={300} defaultValue={60} className="input" /></div>
          <p className="muted md:col-span-2">Se añade a tu calendario personal. Si choca con otro evento, LIFE SYNC te propondrá moverlo.</p>
          <div className="md:col-span-2"><button className="btn">Programar</button></div>
        </form>
      </section>

      <section className="card mb-5">
        <h2 className="h2 mb-3">Rutinas</h2>
        {d.plans.length === 0 ? <Empty icon="dumbbell" tone="brand">Crea tu primera rutina (p. ej. «Pierna» o «Cuerpo completo»).</Empty> : (
          <ul className="divide-y divide-line">
            {d.plans.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                <Link className="flex-1 font-medium hover:underline" href={`/plan/workouts/${p.id}`}>{p.name}</Link>
                <span className="text-muted">{p.exercise_count} ejercicios</span>
              </li>
            ))}
          </ul>
        )}
        <form action={createWorkoutPlanAction} className="mt-3 flex gap-2">
          <input name="name" className="input" required maxLength={60} placeholder="Nombre de la rutina" aria-label="Nombre de la rutina" />
          <button className="btn-ghost">Crear</button>
        </form>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="card">
          <h2 className="h2 mb-3">Historial</h2>
          {d.history.length === 0 ? <Empty>Aún no has completado entrenos.</Empty> : (
            <ul className="space-y-1.5 text-sm">
              {d.history.map((s) => (
                <li key={s.id} className="flex gap-2"><Link className="flex-1 hover:underline" href={`/plan/workouts/session/${s.id}`}>{s.title}</Link>
                  <span className="text-muted">{s.performed_at ? fmtDate(day(s.performed_at)) : STATUS[s.status]} · {s.set_count} series</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="h2 mb-3">Mejores marcas</h2>
          {d.best.length === 0 ? <Empty>Registra series para ver tu progreso.</Empty> : (
            <ul className="space-y-1.5 text-sm">
              {d.best.map((b) => (
                <li key={b.exercise_id} className="flex gap-2"><span className="flex-1">{b.name}</span>
                  <span className="tabular-nums text-muted">{b.best_weight_kg && Number(b.best_weight_kg) > 0 ? `${Number(b.best_weight_kg)} kg` : `${b.best_reps} reps`} · {b.total_sets} series</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="muted mt-5">DAYFLOW registra lo que haces; no da consejo médico ni de entrenamiento personalizado. Consulta a un profesional si tienes dudas de salud.</p>
    </>
  );
}
