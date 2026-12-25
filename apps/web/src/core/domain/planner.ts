import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { emit } from "../life-sync/events";
import { assertMember, one, optionalDate, optionalText, scopeCols, scopeSchema, uuid, type Ctx } from "./common";

// ───────────── Tareas ─────────────
export const taskInput = z.object({
  scope: scopeSchema,
  title: z.string().trim().min(1).max(120),
  notes: optionalText(1000),
  priority: z.coerce.number().int().min(1).max(4).default(3),
  dueDate: optionalDate,
  assignedTo: z.string().optional().transform((v) => v || null).pipe(uuid.nullable()),
});

export interface TaskRow {
  id: string; title: string; notes: string | null; priority: number; due_date: string | null; status: string;
  household_id: string | null; assigned_to: string | null; assignee_name: string | null; completed_at: string | null;
}

export async function createTask(sql: Sql, ctx: Ctx, input: unknown): Promise<string> {
  const d = taskInput.parse(input);
  const [owner, hh] = scopeCols(ctx, d.scope);
  if (d.assignedTo) {
    if (!hh) throw new DomainError("VALIDATION_FAILED", "ASSIGN_ONLY_IN_HOUSEHOLD");
    await assertMember(sql, hh, d.assignedTo);
  }
  const r = await one(sql.query<{ id: string }>(
    `insert into public.tasks(owner_user_id, household_id, title, notes, priority, due_date, assigned_to, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [owner, hh, d.title, d.notes, d.priority, d.dueDate, d.assignedTo, ctx.userId]));
  await emit(sql, ctx, "TaskCreated", { owner_user_id: owner, household_id: hh }, { taskId: r.id, dueDate: d.dueDate });
  return r.id;
}

export async function setTaskDone(sql: Sql, ctx: Ctx, taskId: string, done: boolean) {
  const r = await one(sql.query<{ owner_user_id: string | null; household_id: string | null }>(
    `update public.tasks set status = $2, completed_at = case when $2 = 'done' then now() else null end
     where id = $1 returning owner_user_id, household_id`, [uuid.parse(taskId), done ? "done" : "open"]));
  if (done) await emit(sql, ctx, "TaskCompleted", r, { taskId });
}

export async function deleteTask(sql: Sql, _ctx: Ctx, taskId: string) {
  const r = await sql.query(`delete from public.tasks where id = $1 returning id`, [uuid.parse(taskId)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export async function listTasks(sql: Sql, _ctx: Ctx, opts: { status?: "open" | "done"; dueUntil?: string; limit?: number } = {}): Promise<TaskRow[]> {
  const r = await sql.query<TaskRow>(
    `select t.id, t.title, t.notes, t.priority, t.due_date::text, t.status, t.household_id, t.assigned_to,
            p.display_name as assignee_name, t.completed_at::text
     from public.tasks t left join public.profiles p on p.id = t.assigned_to
     where ($1::text is null or t.status = $1) and ($2::date is null or (t.due_date is not null and t.due_date <= $2))
     order by t.status, t.due_date nulls last, t.priority, t.created_at limit $3`,
    [opts.status ?? null, opts.dueUntil ?? null, opts.limit ?? 200]);
  return r.rows;
}

// ───────────── Calendario ─────────────
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Fecha/hora inválida");

export const eventInput = z.object({
  scope: scopeSchema,
  title: z.string().trim().min(1).max(120),
  start: localDateTime,
  end: localDateTime,
  kind: z.enum(["event", "fixed_block", "meal_prep", "workout"]).default("event"),
  location: optionalText(120),
  timezone: z.string().default("Europe/Madrid"),
});

/** Convierte "YYYY-MM-DDTHH:mm" en hora local de `tz` a instante UTC ISO (correcto en cambios de horario). */
export function localToUtc(local: string, tz: string): string {
  const [datePart, timePart] = local.split("T") as [string, string];
  const [y, mo, d] = datePart.split("-").map(Number) as [number, number, number];
  const [h, mi] = timePart.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offsetAt = (ms: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(ms));
    const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) - ms;
  };
  let ts = guess - offsetAt(guess);
  ts = guess - offsetAt(ts); // segunda pasada para fronteras de DST
  return new Date(ts).toISOString();
}

export interface EventRow { id: string; title: string; starts_at: string; ends_at: string; kind: string; location: string | null; household_id: string | null }

export async function createEvent(sql: Sql, ctx: Ctx, input: unknown): Promise<string> {
  const d = eventInput.parse(input);
  const startsAt = localToUtc(d.start, d.timezone);
  const endsAt = localToUtc(d.end, d.timezone);
  if (new Date(endsAt) <= new Date(startsAt)) throw new DomainError("VALIDATION_FAILED", "END_BEFORE_START");
  const [owner, hh] = scopeCols(ctx, d.scope);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.calendar_events(owner_user_id, household_id, title, starts_at, ends_at, kind, location, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [owner, hh, d.title, startsAt, endsAt, d.kind, d.location, ctx.userId]));
  await emit(sql, ctx, "CalendarEventCreated", { owner_user_id: owner, household_id: hh }, { eventId: r.id, startsAt, endsAt });
  return r.id;
}

export async function moveEvent(sql: Sql, ctx: Ctx, eventId: string, startsAt: string, endsAt: string, opts: { causationId?: string; depth?: number; actorKind?: "user" | "rule" } = {}) {
  const r = await one(sql.query<{ owner_user_id: string | null; household_id: string | null }>(
    `update public.calendar_events set starts_at = $2, ends_at = $3 where id = $1 returning owner_user_id, household_id`,
    [uuid.parse(eventId), startsAt, endsAt]));
  await emit(sql, ctx, "CalendarEventUpdated", r, { eventId, startsAt, endsAt }, opts);
}

export async function deleteEvent(sql: Sql, _ctx: Ctx, eventId: string) {
  const r = await sql.query(`delete from public.calendar_events where id = $1 returning id`, [uuid.parse(eventId)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export async function listEvents(sql: Sql, _ctx: Ctx, fromUtc: string, toUtc: string): Promise<EventRow[]> {
  return (await sql.query<EventRow>(
    `select id, title, starts_at::text, ends_at::text, kind, location, household_id from public.calendar_events
     where starts_at < $2 and ends_at > $1 order by starts_at`, [fromUtc, toUtc])).rows;
}

/** Eventos visibles para el usuario que se solapan con [start, end), excluyendo uno. */
export async function findOverlaps(sql: Sql, startsAt: string, endsAt: string, excludeId: string): Promise<EventRow[]> {
  return (await sql.query<EventRow>(
    `select id, title, starts_at::text, ends_at::text, kind, location, household_id from public.calendar_events
     where id <> $3 and starts_at < $2 and ends_at > $1 order by starts_at`, [startsAt, endsAt, excludeId])).rows;
}
