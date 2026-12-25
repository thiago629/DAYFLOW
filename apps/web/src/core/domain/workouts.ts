import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { emit } from "../life-sync/events";
import { localToUtc } from "./planner";
import { one, optionalText, uuid, type Ctx } from "./common";

/**
 * Entrenamiento: siempre personal (la RLS impide que otros miembros del hogar lo vean).
 * Una sesión programada crea un evento de calendario personal (kind='workout'), así LIFE SYNC detecta solapes
 * y, si el usuario acepta moverlo, la sesión sigue al evento (la hora efectiva es la del evento).
 */

export const MUSCLE_GROUPS = ["piernas", "pecho", "espalda", "hombros", "brazos", "core", "cuerpo_completo", "cardio", "movilidad"] as const;
export const EQUIPMENT = ["ninguno", "mancuernas", "barra", "maquina", "banda", "kettlebell", "otro"] as const;

export interface ExerciseRow { id: string; name: string; muscle_group: string; equipment: string; kind: string; is_curated: boolean }

export async function listExercises(sql: Sql): Promise<ExerciseRow[]> {
  return (await sql.query<ExerciseRow>(
    `select id, name, muscle_group, equipment, kind, is_curated from public.exercises order by muscle_group, name`)).rows;
}

export async function createExercise(sql: Sql, ctx: Ctx, input: unknown): Promise<string> {
  const d = z.object({
    name: z.string().trim().min(1).max(80),
    muscleGroup: z.enum(MUSCLE_GROUPS),
    equipment: z.enum(EQUIPMENT).default("ninguno"),
    kind: z.enum(["strength", "cardio", "mobility"]).default("strength"),
  }).parse(input);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.exercises(owner_user_id, is_curated, name, muscle_group, equipment, kind, created_by)
     values ($1,false,$2,$3,$4,$5,$1) returning id`, [ctx.userId, d.name, d.muscleGroup, d.equipment, d.kind]));
  return r.id;
}

// ───────── Planes ─────────
export interface PlanRow { id: string; name: string; notes: string | null; exercise_count: number; archived: boolean }

export async function createPlan(sql: Sql, ctx: Ctx, input: unknown): Promise<string> {
  const d = z.object({ name: z.string().trim().min(1).max(60), notes: optionalText(500) }).parse(input);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.workout_plans(owner_user_id, name, notes, created_by) values ($1,$2,$3,$1) returning id`,
    [ctx.userId, d.name, d.notes]));
  return r.id;
}

export async function listPlans(sql: Sql, opts: { includeArchived?: boolean } = {}): Promise<PlanRow[]> {
  return (await sql.query<PlanRow>(
    `select p.id, p.name, p.notes, p.archived, (select count(*)::int from public.workout_plan_exercises e where e.plan_id = p.id) as exercise_count
     from public.workout_plans p where ($1 or not p.archived) order by p.archived, p.created_at`, [opts.includeArchived ?? false])).rows;
}

export interface PlanExerciseRow { id: string; exercise_id: string; name: string; muscle_group: string; sets: number; reps: number; target_weight_kg: string | null; rest_sec: number; position: number }

export async function getPlan(sql: Sql, planId: string) {
  const plan = await one(sql.query<{ id: string; name: string; notes: string | null; archived: boolean }>(
    `select id, name, notes, archived from public.workout_plans where id = $1`, [uuid.parse(planId)]));
  const exercises = (await sql.query<PlanExerciseRow>(
    `select pe.id, pe.exercise_id, e.name, e.muscle_group, pe.sets, pe.reps, pe.target_weight_kg::text, pe.rest_sec, pe.position
     from public.workout_plan_exercises pe join public.exercises e on e.id = pe.exercise_id
     where pe.plan_id = $1 order by pe.position, e.name`, [planId])).rows;
  return { ...plan, exercises };
}

const optionalKg = z.union([z.literal(""), z.coerce.number().min(0).max(1000)]).optional()
  .transform((v) => (v === "" || v === undefined ? null : v));

export async function addPlanExercise(sql: Sql, _ctx: Ctx, input: unknown): Promise<string> {
  const d = z.object({
    planId: uuid, exerciseId: uuid,
    sets: z.coerce.number().int().min(1).max(20).default(3),
    reps: z.coerce.number().int().min(1).max(100).default(10),
    targetWeightKg: optionalKg,
    restSec: z.coerce.number().int().min(0).max(900).default(90),
  }).parse(input);
  const pos = await one(sql.query<{ n: number }>(
    `select coalesce(max(position), -1)::int + 1 as n from public.workout_plan_exercises where plan_id = $1`, [d.planId]));
  const r = await sql.query<{ id: string }>(
    `insert into public.workout_plan_exercises(plan_id, exercise_id, position, sets, reps, target_weight_kg, rest_sec)
     values ($1,$2,$3,$4,$5,$6,$7) returning id`, [d.planId, d.exerciseId, pos.n, d.sets, d.reps, d.targetWeightKg, d.restSec]);
  if (!r.rows[0]) throw new DomainError("NOT_FOUND");
  return r.rows[0].id;
}

export async function removePlanExercise(sql: Sql, _ctx: Ctx, id: string) {
  const r = await sql.query(`delete from public.workout_plan_exercises where id = $1 returning id`, [uuid.parse(id)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export async function setPlanArchived(sql: Sql, _ctx: Ctx, planId: string, archived: boolean) {
  const r = await sql.query(`update public.workout_plans set archived = $2 where id = $1 returning id`, [uuid.parse(planId), archived]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

// ───────── Sesiones ─────────
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Fecha/hora inválida");

export async function scheduleSession(sql: Sql, ctx: Ctx, input: unknown): Promise<string> {
  const d = z.object({
    planId: z.string().optional().transform((v) => v || null).pipe(uuid.nullable()),
    title: optionalText(80),
    start: localDateTime,
    durationMin: z.coerce.number().int().min(5).max(300).default(60),
    timezone: z.string().default("Europe/Madrid"),
  }).parse(input);
  let title = d.title;
  if (d.planId) {
    const p = await one(sql.query<{ name: string }>(`select name from public.workout_plans where id = $1`, [d.planId]));
    title ??= p.name;
  }
  if (!title) throw new DomainError("VALIDATION_FAILED", "TITLE_REQUIRED");
  const startsAt = localToUtc(d.start, d.timezone);
  const endsAt = new Date(new Date(startsAt).getTime() + d.durationMin * 60_000).toISOString();
  const ev = await one(sql.query<{ id: string }>(
    `insert into public.calendar_events(owner_user_id, title, starts_at, ends_at, kind, created_by)
     values ($1,$2,$3,$4,'workout',$1) returning id`, [ctx.userId, `Entreno · ${title}`, startsAt, endsAt]));
  const s = await one(sql.query<{ id: string }>(
    `insert into public.workout_sessions(owner_user_id, plan_id, calendar_event_id, title, scheduled_start, duration_min, created_by)
     values ($1,$2,$3,$4,$5,$6,$1) returning id`, [ctx.userId, d.planId, ev.id, title, startsAt, d.durationMin]));
  const scope = { owner_user_id: ctx.userId, household_id: null };
  await emit(sql, ctx, "CalendarEventCreated", scope, { eventId: ev.id, startsAt, endsAt });
  await emit(sql, ctx, "WorkoutScheduled", scope, { sessionId: s.id, eventId: ev.id });
  return s.id;
}

export interface SessionRow {
  id: string; title: string; plan_id: string | null; status: string; starts_at: string; duration_min: number;
  performed_at: string | null; effort: number | null; notes: string | null; set_count: number; volume_kg: string;
}

const SESSION_SELECT = `
  select s.id, s.title, s.plan_id, s.status, coalesce(e.starts_at, s.scheduled_start)::text as starts_at, s.duration_min,
         s.performed_at::text, s.effort, s.notes,
         (select count(*)::int from public.workout_sets w where w.session_id = s.id) as set_count,
         (select coalesce(sum(w.reps * coalesce(w.weight_kg, 0)), 0)::text from public.workout_sets w where w.session_id = s.id) as volume_kg
  from public.workout_sessions s left join public.calendar_events e on e.id = s.calendar_event_id`;

export async function listSessions(sql: Sql, opts: { status?: "scheduled" | "done" | "skipped"; fromUtc?: string; toUtc?: string; limit?: number } = {}): Promise<SessionRow[]> {
  return (await sql.query<SessionRow>(
    `${SESSION_SELECT}
     where ($1::text is null or s.status = $1)
       and ($2::timestamptz is null or coalesce(e.starts_at, s.scheduled_start) >= $2)
       and ($3::timestamptz is null or coalesce(e.starts_at, s.scheduled_start) < $3)
     order by coalesce(e.starts_at, s.scheduled_start) ${opts.status === "scheduled" ? "asc" : "desc"} limit $4`,
    [opts.status ?? null, opts.fromUtc ?? null, opts.toUtc ?? null, opts.limit ?? 50])).rows;
}

export interface SetRow { id: string; exercise_id: string; name: string; set_no: number; reps: number; weight_kg: string | null }

export async function getSession(sql: Sql, sessionId: string) {
  const session = await one(sql.query<SessionRow>(`${SESSION_SELECT} where s.id = $1`, [uuid.parse(sessionId)]));
  const sets = (await sql.query<SetRow>(
    `select w.id, w.exercise_id, e.name, w.set_no, w.reps, w.weight_kg::text from public.workout_sets w
     join public.exercises e on e.id = w.exercise_id where w.session_id = $1 order by w.created_at`, [sessionId])).rows;
  const planExercises = session.plan_id ? (await getPlan(sql, session.plan_id).catch(() => null))?.exercises ?? [] : [];
  return { session, sets, planExercises };
}

async function assertSessionStatus(sql: Sql, sessionId: string, allowed: string[]) {
  const s = await one(sql.query<{ status: string }>(`select status from public.workout_sessions where id = $1`, [uuid.parse(sessionId)]));
  if (!allowed.includes(s.status)) throw new DomainError("BUSINESS_RULE", "SESSION_STATUS");
}

export async function logSet(sql: Sql, _ctx: Ctx, input: unknown): Promise<string> {
  const d = z.object({
    sessionId: uuid, exerciseId: uuid,
    reps: z.coerce.number().int().min(0).max(500),
    weightKg: optionalKg,
  }).parse(input);
  await assertSessionStatus(sql, d.sessionId, ["scheduled", "done"]);
  const n = await one(sql.query<{ n: number }>(
    `select count(*)::int + 1 as n from public.workout_sets where session_id = $1 and exercise_id = $2`, [d.sessionId, d.exerciseId]));
  const r = await sql.query<{ id: string }>(
    `insert into public.workout_sets(session_id, exercise_id, set_no, reps, weight_kg) values ($1,$2,$3,$4,$5) returning id`,
    [d.sessionId, d.exerciseId, n.n, d.reps, d.weightKg]);
  if (!r.rows[0]) throw new DomainError("NOT_FOUND");
  return r.rows[0].id;
}

export async function deleteSet(sql: Sql, _ctx: Ctx, setId: string) {
  const r = await sql.query(`delete from public.workout_sets where id = $1 returning id`, [uuid.parse(setId)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export async function completeSession(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({
    sessionId: uuid,
    effort: z.union([z.literal(""), z.coerce.number().int().min(1).max(10)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
    notes: optionalText(500),
  }).parse(input);
  await assertSessionStatus(sql, d.sessionId, ["scheduled"]);
  await sql.query(`update public.workout_sessions set status = 'done', performed_at = now(), effort = $2, notes = $3 where id = $1`,
    [d.sessionId, d.effort, d.notes]);
  await emit(sql, ctx, "WorkoutCompleted", { owner_user_id: ctx.userId, household_id: null }, { sessionId: d.sessionId });
}

/** Saltar una sesión libera su hueco en el calendario (se borra el evento personal enlazado). */
export async function skipSession(sql: Sql, ctx: Ctx, sessionId: string) {
  await assertSessionStatus(sql, sessionId, ["scheduled"]);
  const s = await one(sql.query<{ calendar_event_id: string | null }>(
    `update public.workout_sessions set status = 'skipped' where id = $1 returning calendar_event_id`, [sessionId]));
  if (s.calendar_event_id) await sql.query(`delete from public.calendar_events where id = $1 and owner_user_id = $2`, [s.calendar_event_id, ctx.userId]);
}

export async function deleteSession(sql: Sql, ctx: Ctx, sessionId: string) {
  const s = await one(sql.query<{ calendar_event_id: string | null }>(
    `delete from public.workout_sessions where id = $1 returning calendar_event_id`, [uuid.parse(sessionId)]));
  if (s.calendar_event_id) await sql.query(`delete from public.calendar_events where id = $1 and owner_user_id = $2`, [s.calendar_event_id, ctx.userId]);
}

// ───────── Progreso ─────────
export interface ProgressRow { exercise_id: string; name: string; best_weight_kg: string | null; best_reps: number; total_sets: number; last_at: string }

/** Mejor marca por ejercicio (solo sesiones completadas). Datos reales del usuario, sin estimaciones. */
export async function progress(sql: Sql, limit = 20): Promise<ProgressRow[]> {
  return (await sql.query<ProgressRow>(
    `select w.exercise_id, e.name, max(w.weight_kg)::text as best_weight_kg, max(w.reps)::int as best_reps,
            count(*)::int as total_sets, max(s.performed_at)::text as last_at
     from public.workout_sets w join public.workout_sessions s on s.id = w.session_id
     join public.exercises e on e.id = w.exercise_id
     where s.status = 'done' group by w.exercise_id, e.name order by max(s.performed_at) desc limit $1`, [limit])).rows;
}

export async function weeklyStats(sql: Sql, fromUtc: string) {
  return one(sql.query<{ done: number; skipped: number; scheduled: number; minutes: number }>(
    `select count(*) filter (where status = 'done')::int as done, count(*) filter (where status = 'skipped')::int as skipped,
            count(*) filter (where status = 'scheduled')::int as scheduled,
            coalesce(sum(duration_min) filter (where status = 'done'), 0)::int as minutes
     from public.workout_sessions where scheduled_start >= $1 and scheduled_start < ($1::timestamptz + interval '7 days')`, [fromUtc]));
}
