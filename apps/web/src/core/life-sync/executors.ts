import type { Sql } from "../db/database";
import type { Ctx } from "../domain/common";
import { scopeCols, scopeSchema } from "../domain/common";
import { createEvent, createTask } from "../domain/planner";
import { addItems } from "../domain/lists";
import { addExpense } from "../domain/budget";
import { addInventoryItem } from "../domain/inventory";
import { scheduleSession } from "../domain/workouts";
import { getProfile } from "../domain/profile";

/**
 * Ejecutores de cambios propuestos por el asistente (JUST TELL DAYFLOW, escaneos).
 * Cada cambio se vuelve a validar con los esquemas del dominio y se ejecuta como el usuario (RLS):
 * aunque el modelo devolviera algo malicioso, no puede saltarse permisos ni validaciones.
 * Devuelven el resultado y la operación inversa para «Deshacer».
 */
export type Change = { op: string; [k: string]: unknown };
type Undo = Record<string, unknown>;

async function groceryList(sql: Sql, ctx: Ctx, scope: string): Promise<string> {
  const [owner, hh] = scopeCols(ctx, scopeSchema.parse(scope));
  const found = (await sql.query<{ id: string }>(
    `select id from public.lists where status = 'active' and list_type = 'grocery'
       and ((household_id is not null and household_id = $1) or (owner_user_id is not null and owner_user_id = $2))
     order by created_at desc limit 1`, [hh, owner])).rows[0];
  if (found) return found.id;
  return (await sql.query<{ id: string }>(
    `insert into public.lists(owner_user_id, household_id, title, list_type, created_by) values ($1,$2,'Compra','grocery',$3) returning id`,
    [owner, hh, ctx.userId])).rows[0]!.id;
}

export const ASSISTANT_OPS = new Set(["task.create", "event.create", "list.add_items", "expense.create", "workout.schedule", "inventory.add"]);

export async function applyAssistantChange(sql: Sql, ctx: Ctx, ch: Change): Promise<{ result: Record<string, unknown>; undo: Undo[] }> {
  switch (ch.op) {
    case "task.create": {
      const id = await createTask(sql, ctx, { scope: ch.scope, title: ch.title, dueDate: ch.dueDate ?? undefined, priority: ch.priority ?? 3 });
      return { result: { op: ch.op, id }, undo: [{ op: "task.delete", id }] };
    }
    case "event.create": {
      const tz = (await getProfile(sql, ctx)).timezone;
      const id = await createEvent(sql, ctx, { scope: ch.scope, title: ch.title, start: ch.start, end: ch.end, timezone: tz });
      return { result: { op: ch.op, id }, undo: [{ op: "event.delete", id }] };
    }
    case "list.add_items": {
      const listId = await groceryList(sql, ctx, String(ch.scope));
      const items = (ch.items as unknown[]).map(String).map((s) => s.replace(/[,;\n]/g, " ").trim()).filter(Boolean).slice(0, 30);
      const ids = await addItems(sql, ctx, listId, items.join(", "));
      return { result: { op: ch.op, listId, count: ids.length }, undo: [{ op: "list.remove_items", ids }] };
    }
    case "expense.create": {
      const id = await addExpense(sql, ctx, { scope: ch.scope, amount: ch.amount, category: ch.category, occurredOn: ch.occurredOn, merchant: ch.merchant ?? undefined });
      return { result: { op: ch.op, id }, undo: [{ op: "expense.delete", id }] };
    }
    case "workout.schedule": {
      const tz = (await getProfile(sql, ctx)).timezone;
      const id = await scheduleSession(sql, ctx, { title: ch.title, start: ch.start, durationMin: ch.durationMin ?? 60, timezone: tz });
      return { result: { op: ch.op, id }, undo: [{ op: "workout.delete", id }] };
    }
    case "inventory.add": {
      const id = await addInventoryItem(sql, ctx, {
        scope: ch.scope, name: ch.name, quantity: ch.quantity == null ? undefined : String(ch.quantity),
        unit: ch.quantity == null ? undefined : ch.unit, expiryDate: ch.expiryDate ?? undefined,
      });
      if (ch.source === "scan" || ch.source === "receipt") await sql.query(`update public.inventory_items set source = $2 where id = $1`, [id, ch.source]);
      return { result: { op: ch.op, id }, undo: [{ op: "inventory.delete", id }] };
    }
    default:
      throw new Error(`unknown op ${ch.op}`);
  }
}

/** Deshace lo creado (si sigue existiendo). Devuelve false si la operación no es de este módulo. */
export async function undoAssistantChange(sql: Sql, ctx: Ctx, u: Change): Promise<Record<string, unknown> | null> {
  const del = async (table: string, id: unknown) =>
    (await sql.query(`delete from public.${table} where id = $1 returning id`, [id])).rows.length > 0;
  switch (u.op) {
    case "task.delete": return { op: u.op, ok: await del("tasks", u.id) };
    case "event.delete": return { op: u.op, ok: await del("calendar_events", u.id) };
    case "expense.delete": return { op: u.op, ok: await del("expenses", u.id) };
    case "inventory.delete": return { op: u.op, ok: await del("inventory_items", u.id) };
    case "list.remove_items": {
      const r = await sql.query(`delete from public.list_items where id = any($1::uuid[]) and completed_at is null returning id`, [u.ids]);
      return { op: u.op, removed: r.rows.length };
    }
    case "workout.delete": {
      const s = (await sql.query<{ calendar_event_id: string | null }>(
        `delete from public.workout_sessions where id = $1 returning calendar_event_id`, [u.id])).rows[0];
      if (s?.calendar_event_id) await sql.query(`delete from public.calendar_events where id = $1 and owner_user_id = $2`, [s.calendar_event_id, ctx.userId]);
      return { op: u.op, ok: Boolean(s) };
    }
    default: return null;
  }
}
