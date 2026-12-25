import type { Sql } from "../db/database";
import { addDays, todayISO, uuid, type Ctx } from "./common";
import { localToUtc } from "./planner";

/**
 * Avisos dentro de la app, generados a partir de datos reales del usuario (nunca inventados).
 * Idempotentes: cada aviso tiene una dedupe_key única por usuario.
 */
export async function generateReminders(sql: Sql, ctx: Ctx, tz: string): Promise<number> {
  const today = todayISO(tz);
  const dayStart = localToUtc(`${today}T00:00`, tz);
  const dayEnd = localToUtc(`${addDays(today, 1)}T00:00`, tz);
  const ins = `insert into public.notifications(user_id, kind, title, link, dedupe_key)`;
  const conflict = `on conflict (user_id, dedupe_key) do nothing`;
  const counts = await Promise.all([
    // Tareas que vencen hoy o vencidas: personales o asignadas a mí.
    sql.query(`${ins} select $1, 'task_due', case when t.due_date < $2::date then 'Tarea vencida: ' else 'Vence hoy: ' end || t.title, '/plan',
                 'task:' || t.id || ':' || $2 from public.tasks t
               where t.status = 'open' and t.due_date <= $2::date and (t.owner_user_id = $1 or t.assigned_to = $1) ${conflict}`, [ctx.userId, today]),
    // Eventos que empiezan en las próximas 2 horas.
    sql.query(`${ins} select $1, 'event_soon', 'Pronto: ' || e.title, '/plan/calendar', 'event:' || e.id || ':' || e.starts_at::text
               from public.calendar_events e where e.starts_at > now() and e.starts_at <= now() + interval '2 hours' ${conflict}`, [ctx.userId]),
    // Alimentos que caducan en 2 días o menos.
    sql.query(`${ins} select $1, 'expiring', 'Caduca pronto: ' || i.name, '/home', 'exp:' || i.id || ':' || i.expiry_date::text
               from public.inventory_items i where i.state in ('available','low') and i.expiry_date is not null
                 and i.expiry_date <= $2::date + 2 ${conflict}`, [ctx.userId, today]),
    // Entrenos programados para hoy.
    sql.query(`${ins} select $1, 'workout_today', 'Hoy entrenas: ' || s.title, '/plan/workouts/session/' || s.id, 'wk:' || s.id
               from public.workout_sessions s where s.status = 'scheduled' and s.scheduled_start >= $2 and s.scheduled_start < $3 ${conflict}`,
      [ctx.userId, dayStart, dayEnd]),
    // Sugerencias pendientes de LIFE SYNC.
    sql.query(`${ins} select $1, 'proposal', 'Sugerencia: ' || left(p.summary, 140), '/today', 'prop:' || p.id
               from public.action_proposals p where p.status = 'pending' ${conflict}`, [ctx.userId]),
  ]);
  return counts.reduce((n, r) => n + ((r as { affectedRows?: number }).affectedRows ?? 0), 0);
}

export interface NotificationRow { id: string; kind: string; title: string; link: string | null; read_at: string | null; created_at: string }

export async function listNotifications(sql: Sql, limit = 50): Promise<NotificationRow[]> {
  return (await sql.query<NotificationRow>(
    `select id, kind, title, link, read_at::text, created_at::text from public.notifications order by created_at desc limit $1`, [limit])).rows;
}

export async function unreadNotifications(sql: Sql, limit = 5): Promise<{ count: number; latest: NotificationRow[] }> {
  const c = await sql.query<{ n: number }>(`select count(*)::int as n from public.notifications where read_at is null`);
  const latest = (await sql.query<NotificationRow>(
    `select id, kind, title, link, read_at::text, created_at::text from public.notifications where read_at is null order by created_at desc limit $1`, [limit])).rows;
  return { count: c.rows[0]?.n ?? 0, latest };
}

export async function markRead(sql: Sql, id?: string) {
  if (id) await sql.query(`update public.notifications set read_at = now() where id = $1 and read_at is null`, [uuid.parse(id)]);
  else await sql.query(`update public.notifications set read_at = now() where read_at is null`);
}

/** Marca de cambio más reciente visible para el usuario (personal + hogares activos). */
export async function latestChange(sql: Sql): Promise<string | null> {
  const r = await sql.query<{ m: string | null }>(`select max(changed_at)::text as m from public.change_marks`);
  return r.rows[0]?.m ?? null;
}
