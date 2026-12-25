import Link from "next/link";
import { read } from "@/server/session";
import { addPlanExerciseAction, archiveWorkoutPlanAction, createExerciseAction, removePlanExerciseAction, scheduleWorkoutAction } from "@/server/actions";
import { EQUIPMENT, MUSCLE_GROUPS, getPlan, listExercises } from "@/core/domain/workouts";
import { addDays, todayISO } from "@/core/domain/common";
import { getProfile } from "@/core/domain/profile";
import { Empty, ErrorBanner, PageHeader } from "@/components/ui";

export const metadata = { title: "Rutina" };
const label = (s: string) => s.replace("_", " ");

export default async function WorkoutPlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const [plan, exercises, profile] = await Promise.all([getPlan(sql, id), listExercises(sql), getProfile(sql, ctx)]);
    return { plan, exercises, today: todayISO(profile.timezone) };
  });
  const here = `/plan/workouts/${id}`;
  return (
    <>
      <PageHeader title={d.plan.name} subtitle={d.plan.archived ? "Rutina archivada" : "Rutina de entrenamiento"}
        action={<Link className="btn-ghost" href="/plan/workouts">← Entreno</Link>} />
      <ErrorBanner code={sp.e} />
      <section className="card mb-5">
        <h2 className="h2 mb-3">Ejercicios</h2>
        {d.plan.exercises.length === 0 ? <Empty icon="dumbbell" tone="brand">Añade ejercicios a la rutina.</Empty> : (
          <ol className="divide-y divide-line">
            {d.plan.exercises.map((e, i) => (
              <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-5 text-muted tabular-nums">{i + 1}.</span>
                <span className="flex-1"><span className="font-medium">{e.name}</span> <span className="text-muted">· {label(e.muscle_group)}</span></span>
                <span className="tabular-nums text-muted">{e.sets}×{e.reps}{e.target_weight_kg ? ` · ${Number(e.target_weight_kg)} kg` : ""} · {e.rest_sec}s</span>
                <form action={removePlanExerciseAction}><input type="hidden" name="planId" value={id} /><input type="hidden" name="id" value={e.id} />
                  <button aria-label={`Quitar ${e.name}`} className="px-2 text-muted hover:text-danger">×</button></form>
              </li>
            ))}
          </ol>
        )}
        <form action={addPlanExerciseAction} className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-6">
          <input type="hidden" name="planId" value={id} />
          <div className="sm:col-span-6"><label className="label" htmlFor="pe-ex">Ejercicio</label>
            <select id="pe-ex" name="exerciseId" className="input" required>
              {MUSCLE_GROUPS.map((g) => {
                const list = d.exercises.filter((e) => e.muscle_group === g);
                return list.length ? <optgroup key={g} label={label(g)}>{list.map((e) => <option key={e.id} value={e.id}>{e.name}{e.is_curated ? "" : " (propio)"}</option>)}</optgroup> : null;
              })}
            </select></div>
          <div><label className="label" htmlFor="pe-sets">Series</label><input id="pe-sets" name="sets" type="number" min={1} max={20} defaultValue={3} className="input" /></div>
          <div><label className="label" htmlFor="pe-reps">Reps</label><input id="pe-reps" name="reps" type="number" min={1} max={100} defaultValue={10} className="input" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="pe-kg">Peso objetivo (kg)</label><input id="pe-kg" name="targetWeightKg" type="number" min={0} max={1000} step="0.5" className="input" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="pe-rest">Descanso (s)</label><input id="pe-rest" name="restSec" type="number" min={0} max={900} defaultValue={90} className="input" /></div>
          <div className="sm:col-span-6"><button className="btn-ghost">Añadir a la rutina</button></div>
        </form>
      </section>

      <form action={scheduleWorkoutAction} className="card mb-5 flex flex-wrap items-end gap-2">
        <input type="hidden" name="planId" value={id} /><input type="hidden" name="back" value={here} />
        <div><label className="label" htmlFor="s-start">Programar esta rutina</label><input id="s-start" name="start" type="datetime-local" className="input" required defaultValue={`${addDays(d.today, 1)}T18:00`} /></div>
        <div><label className="label" htmlFor="s-dur">Minutos</label><input id="s-dur" name="durationMin" type="number" min={5} max={300} defaultValue={60} className="input w-24" /></div>
        <button className="btn">Programar</button>
      </form>

      <details className="card mb-5">
        <summary className="cursor-pointer font-medium">¿No está tu ejercicio? Crear uno propio</summary>
        <form action={createExerciseAction} className="mt-3 grid gap-2 sm:grid-cols-3">
          <input type="hidden" name="back" value={here} />
          <input name="name" className="input sm:col-span-3" required maxLength={80} placeholder="Nombre" aria-label="Nombre del ejercicio" />
          <select name="muscleGroup" className="input" aria-label="Grupo muscular">{MUSCLE_GROUPS.map((g) => <option key={g} value={g}>{label(g)}</option>)}</select>
          <select name="equipment" className="input" aria-label="Material">{EQUIPMENT.map((g) => <option key={g} value={g}>{g}</option>)}</select>
          <select name="kind" className="input" aria-label="Tipo"><option value="strength">Fuerza</option><option value="cardio">Cardio</option><option value="mobility">Movilidad</option></select>
          <div className="sm:col-span-3"><button className="btn-ghost">Crear ejercicio</button></div>
        </form>
      </details>

      <form action={archiveWorkoutPlanAction}>
        <input type="hidden" name="planId" value={id} /><input type="hidden" name="archived" value={d.plan.archived ? "0" : "1"} />
        <button className="btn-ghost">{d.plan.archived ? "Restaurar rutina" : "Archivar rutina"}</button>
      </form>
    </>
  );
}
