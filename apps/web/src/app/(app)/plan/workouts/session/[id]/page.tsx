import Link from "next/link";
import { read } from "@/server/session";
import { completeWorkoutAction, deleteSetAction, deleteWorkoutAction, logSetAction, skipWorkoutAction } from "@/server/actions";
import { getSession, listExercises } from "@/core/domain/workouts";
import { getProfile } from "@/core/domain/profile";
import { ErrorBanner, Notice, PageHeader, fmtTime } from "@/components/ui";

export const metadata = { title: "Sesión" };
const STATUS: Record<string, string> = { scheduled: "Programado", done: "Hecho", skipped: "Saltado" };

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const [s, exercises, profile] = await Promise.all([getSession(sql, id), listExercises(sql), getProfile(sql, ctx)]);
    return { ...s, exercises, tz: profile.timezone };
  });
  const { session } = d;
  const when = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: d.tz }).format(new Date(session.starts_at));
  const open = session.status !== "skipped";
  // Ejercicios a registrar: los de la rutina primero; el resto, en el desplegable libre.
  const planIds = new Set(d.planExercises.map((e) => e.exercise_id));
  return (
    <>
      <PageHeader title={session.title} subtitle={`${when} · ${fmtTime(session.starts_at, d.tz)} · ${session.duration_min} min · ${STATUS[session.status]}`}
        action={<Link className="btn-ghost" href="/plan/workouts">← Entreno</Link>} />
      <ErrorBanner code={sp.e} />
      {sp.done && <Notice>Entreno completado. Volumen total: {Number(session.volume_kg)} kg.</Notice>}

      {d.planExercises.length > 0 && (
        <section className="mb-5 space-y-3">
          {d.planExercises.map((pe) => {
            const done = d.sets.filter((s) => s.exercise_id === pe.exercise_id);
            return (
              <div key={pe.id} className="card">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h2 className="font-semibold">{pe.name}</h2>
                  <span className="text-sm tabular-nums text-muted">objetivo {pe.sets}×{pe.reps}{pe.target_weight_kg ? ` · ${Number(pe.target_weight_kg)} kg` : ""} · {done.length}/{pe.sets}</span>
                </div>
                {done.length > 0 && (
                  <ul className="mb-2 flex flex-wrap gap-2">
                    {done.map((s) => (
                      <li key={s.id} className="chip gap-1 tabular-nums">#{s.set_no} {s.reps}{s.weight_kg ? ` × ${Number(s.weight_kg)} kg` : " reps"}
                        {open && <form action={deleteSetAction} className="inline"><input type="hidden" name="sessionId" value={id} /><input type="hidden" name="id" value={s.id} /><button aria-label={`Borrar serie ${s.set_no} de ${pe.name}`} className="ml-1 text-muted hover:text-danger">×</button></form>}</li>
                    ))}
                  </ul>
                )}
                {open && (
                  <form action={logSetAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="sessionId" value={id} /><input type="hidden" name="exerciseId" value={pe.exercise_id} />
                    <div><label className="label" htmlFor={`r-${pe.id}`}>Reps</label><input id={`r-${pe.id}`} name="reps" type="number" min={0} max={500} defaultValue={pe.reps} className="input w-20" required /></div>
                    <div><label className="label" htmlFor={`k-${pe.id}`}>Kg</label><input id={`k-${pe.id}`} name="weightKg" type="number" min={0} max={1000} step="0.5" defaultValue={pe.target_weight_kg ? Number(pe.target_weight_kg) : undefined} className="input w-24" /></div>
                    <button className="btn-ghost">+ Serie</button>
                  </form>
                )}
              </div>
            );
          })}
        </section>
      )}

      {open && (
        <form action={logSetAction} className="card mb-5 flex flex-wrap items-end gap-2">
          <input type="hidden" name="sessionId" value={id} />
          <div className="flex-1"><label className="label" htmlFor="x-ex">{d.planExercises.length ? "Otro ejercicio" : "Ejercicio"}</label>
            <select id="x-ex" name="exerciseId" className="input">{d.exercises.filter((e) => !planIds.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
          <div><label className="label" htmlFor="x-r">Reps</label><input id="x-r" name="reps" type="number" min={0} max={500} defaultValue={10} className="input w-20" required /></div>
          <div><label className="label" htmlFor="x-k">Kg</label><input id="x-k" name="weightKg" type="number" min={0} max={1000} step="0.5" className="input w-24" /></div>
          <button className="btn-ghost">+ Serie</button>
        </form>
      )}

      {d.sets.filter((s) => !planIds.has(s.exercise_id)).length > 0 && (
        <section className="card mb-5">
          <h2 className="h2 mb-2">Otras series</h2>
          <ul className="space-y-1 text-sm">
            {d.sets.filter((s) => !planIds.has(s.exercise_id)).map((s) => (
              <li key={s.id} className="flex gap-2"><span className="flex-1">{s.name} #{s.set_no}</span><span className="tabular-nums text-muted">{s.reps}{s.weight_kg ? ` × ${Number(s.weight_kg)} kg` : " reps"}</span>
                {open && <form action={deleteSetAction}><input type="hidden" name="sessionId" value={id} /><input type="hidden" name="id" value={s.id} /><button aria-label={`Borrar serie ${s.set_no} de ${s.name}`} className="px-2 text-muted hover:text-danger">×</button></form>}</li>
            ))}
          </ul>
        </section>
      )}

      {session.status === "scheduled" && (
        <form action={completeWorkoutAction} className="card mb-5 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="sessionId" value={id} />
          <div><label className="label" htmlFor="c-eff">Esfuerzo percibido (1–10)</label><input id="c-eff" name="effort" type="number" min={1} max={10} className="input" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="c-notes">Notas</label><input id="c-notes" name="notes" maxLength={500} className="input" /></div>
          <div className="sm:col-span-3"><button className="btn">Marcar como hecho</button></div>
        </form>
      )}
      {session.status === "done" && (session.effort || session.notes) && (
        <p className="muted mb-5">{session.effort ? `Esfuerzo ${session.effort}/10. ` : ""}{session.notes}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {session.status === "scheduled" && (
          <form action={skipWorkoutAction}><input type="hidden" name="sessionId" value={id} /><button className="btn-ghost">Saltar (libera el hueco del calendario)</button></form>
        )}
        <details>
          <summary className="btn-danger cursor-pointer list-none">Eliminar sesión</summary>
          <form action={deleteWorkoutAction} className="mt-2"><input type="hidden" name="sessionId" value={id} />
            <p className="muted mb-2">Se borrarán la sesión, sus series y su evento del calendario. No se puede deshacer.</p>
            <button className="btn-danger">Sí, eliminar</button></form>
        </details>
      </div>
    </>
  );
}
