import type { Sql } from "../db/database";
import type { Ctx } from "../domain/common";

export type EventType =
  | "TaskCreated" | "TaskUpdated" | "TaskCompleted"
  | "CalendarEventCreated" | "CalendarEventUpdated"
  | "MealPlanCreated" | "MealPlanUpdated" | "MealPlanConfirmed"
  | "ShoppingListCreated" | "ShoppingItemCompleted"
  | "InventoryItemUpdated"
  | "ExpenseRecorded" | "BudgetUpdated"
  | "WorkoutScheduled" | "WorkoutCompleted";

export interface EmitOptions { causationId?: string | null; depth?: number; actorKind?: "user" | "rule" | "assistant" | "system" }

/**
 * Outbox: inserta el evento en la MISMA transacción que el cambio de negocio.
 * Si la transacción falla, el evento no existe; si se confirma, LIFE SYNC lo procesará.
 */
export async function emit(
  sql: Sql, ctx: Ctx, type: EventType,
  scope: { owner_user_id: string | null; household_id: string | null },
  payload: Record<string, unknown>, opts: EmitOptions = {},
): Promise<string> {
  const r = await sql.query<{ id: string }>(
    `insert into public.domain_events(type, owner_user_id, household_id, payload, causation_id, depth, actor_user_id, actor_kind)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [type, scope.owner_user_id, scope.household_id, JSON.stringify(payload), opts.causationId ?? null, opts.depth ?? 0,
     ctx.userId, opts.actorKind ?? "user"]);
  return r.rows[0]!.id;
}
