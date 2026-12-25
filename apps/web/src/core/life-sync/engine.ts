import type { Database, Sql } from "../db/database";
import type { Ctx } from "../domain/common";
import { findOverlaps } from "../domain/planner";
import { planRequirements } from "../domain/meals";
import { emit } from "./events";
import { DomainError } from "../errors";
import { ASSISTANT_OPS, applyAssistantChange, undoAssistantChange } from "./executors";

/**
 * LIFE SYNC ENGINE — reglas deterministas que reaccionan a eventos de dominio.
 *
 * Garantías:
 *  - Idempotencia: (rule_code, event_id) en processed_events; una regla nunca procesa dos veces el mismo evento.
 *  - Sin bucles: los eventos generados por reglas llevan causation_id y depth+1; depth > MAX_DEPTH se ignora.
 *  - Seguridad: todo se ejecuta como el usuario actor (RLS activo). Una regla no puede tocar datos que el usuario no ve.
 *  - Propiedad: la regla de compra solo modifica items con origin='meal_plan'; lo manual nunca se toca.
 *  - Riesgo: A1 (reversible, bajo impacto) se aplica y se registra; A2 se queda como propuesta pendiente.
 */
export const MAX_DEPTH = 3;

interface DomainEventRow {
  id: string; type: string; owner_user_id: string | null; household_id: string | null;
  payload: Record<string, unknown>; depth: number; actor_user_id: string;
}

interface Rule {
  code: string;
  on: string[];
  run(sql: Sql, ctx: Ctx, ev: DomainEventRow): Promise<void>;
}

const scopeOf = (ev: DomainEventRow) => ({ owner_user_id: ev.owner_user_id, household_id: ev.household_id });

// ───────── Regla 1: el plan de comidas mantiene su lista de la compra ─────────
async function syncShoppingFromPlan(sql: Sql, ctx: Ctx, ev: DomainEventRow) {
  const planId = String(ev.payload.planId ?? "");
  if (!planId) return;
  const plan = (await sql.query<{ id: string; name: string; status: string }>(
    `select id, name, status from public.meal_plans where id = $1`, [planId])).rows[0];
  if (!plan || plan.status !== "confirmed") return; // solo planes confirmados generan compra

  let list = (await sql.query<{ id: string }>(
    `select id from public.lists where linked_plan_id = $1 and status = 'active' limit 1`, [planId])).rows[0];
  if (!list) {
    list = (await sql.query<{ id: string }>(
      `insert into public.lists(owner_user_id, household_id, title, list_type, linked_plan_id, created_by)
       values ($1,$2,$3,'grocery',$4,$5) returning id`,
      [ev.owner_user_id, ev.household_id, `Compra · ${plan.name}`, planId, ctx.userId])).rows[0]!;
  }

  const reqs = (await planRequirements(sql, planId)).filter((r) => r.to_buy > 0);
  const existing = (await sql.query<{ id: string; ingredient_id: string | null; unit: string | null; completed_at: string | null; quantity: string | null }>(
    `select id, ingredient_id, unit, completed_at, quantity::text from public.list_items where list_id = $1 and origin = 'meal_plan'`, [list.id])).rows;
  const key = (ing: string | null, unit: string | null) => `${ing}|${unit}`;
  const byKey = new Map(existing.map((e) => [key(e.ingredient_id, e.unit), e]));
  const wanted = new Set<string>();
  let added = 0, updated = 0, removed = 0;

  for (const r of reqs) {
    const k = key(r.ingredient_id, r.unit);
    wanted.add(k);
    const qty = r.unit === "ud" ? Math.ceil(r.to_buy) : Math.ceil(r.to_buy / 10) * 10; // redondeo práctico
    const cur = byKey.get(k);
    if (!cur) {
      await sql.query(
        `insert into public.list_items(list_id, name, ingredient_id, quantity, unit, category, origin, origin_ref, estimated_price_minor, created_by)
         values ($1,$2,$3,$4,$5,$6,'meal_plan',$7,$8,$9)`,
        [list.id, r.name, r.ingredient_id, qty, r.unit, r.category, planId, r.est_price_minor, ctx.userId]);
      added++;
    } else if (!cur.completed_at && Number(cur.quantity) !== qty) {
      await sql.query(`update public.list_items set quantity = $2, estimated_price_minor = $3 where id = $1`, [cur.id, qty, r.est_price_minor]);
      updated++;
    }
  }
  for (const e of existing) {
    if (!wanted.has(key(e.ingredient_id, e.unit)) && !e.completed_at) {
      await sql.query(`delete from public.list_items where id = $1`, [e.id]);
      removed++;
    }
  }
  await recordAutoApplied(sql, ctx, ev, "meal_plan.sync_shopping", "A1",
    `Lista de la compra actualizada desde el plan: ${added} añadidos, ${updated} ajustados, ${removed} retirados.`,
    { listId: list.id, added, updated, removed });
}

// ───────── Regla 2: conflictos de calendario → propuesta (A2, requiere decisión) ─────────
async function detectConflicts(sql: Sql, ctx: Ctx, ev: DomainEventRow) {
  const eventId = String(ev.payload.eventId ?? "");
  if (!eventId) return;
  // Usar los tiempos ACTUALES (el evento pudo moverse después de emitirse).
  const me = (await sql.query<{ title: string; starts_at: string; ends_at: string }>(
    `select title, starts_at::text, ends_at::text from public.calendar_events where id = $1`, [eventId])).rows[0];
  if (!me) return;
  const startsAt = new Date(me.starts_at).toISOString();
  const endsAt = new Date(me.ends_at).toISOString();
  const overlaps = await findOverlaps(sql, startsAt, endsAt, eventId);
  if (!overlaps.length) return;
  // Se propone mover el evento más reciente; el que ya existía se respeta.
  const newer = await sql.query(
    `select 1 from public.calendar_events where id = any($1::uuid[])
       and created_at > (select created_at from public.calendar_events where id = $2)`, [overlaps.map((o) => o.id), eventId]);
  if (newer.rows.length) return;
  // Un mismo conflicto solo genera una propuesta pendiente.
  const dup = await sql.query(
    `select 1 from public.action_proposals where status = 'pending' and rule_code = 'calendar.detect_conflicts'
       and exists (select 1 from jsonb_array_elements(changes) c where c->>'eventId' = any($1::text[]))`,
    [[eventId, ...overlaps.map((o) => o.id)]]);
  if (dup.rows.length) return;
  // Propuesta: mover el evento nuevo justo después del último solape.
  const latestEnd = overlaps.reduce((m, o) => (new Date(o.ends_at) > m ? new Date(o.ends_at) : m), new Date(0));
  const duration = new Date(endsAt).getTime() - new Date(startsAt).getTime();
  const newStart = latestEnd.toISOString();
  const newEnd = new Date(latestEnd.getTime() + duration).toISOString();
  await sql.query(
    `insert into public.action_proposals(owner_user_id, household_id, origin, rule_code, event_id, summary, changes, risk, idempotency_key, created_by)
     values ($1,$2,'rule','calendar.detect_conflicts',$3,$4,$5,'A2',$6,$7) on conflict (idempotency_key) do nothing`,
    [ev.owner_user_id, ev.household_id, ev.id,
     `«${me.title}» se solapa con ${overlaps.map((o) => `«${o.title}»`).join(", ")}. ¿Moverlo a continuación?`,
     JSON.stringify([{ op: "calendar.move", eventId, startsAt: newStart, endsAt: newEnd, prev: { startsAt, endsAt } }]),
     `conflict:${eventId}:${startsAt}`, ctx.userId]);
}

// ───────── Regla 3: inventario agotado/bajo → sugerir añadir a la lista activa ─────────
async function inventoryShortfalls(sql: Sql, ctx: Ctx, ev: DomainEventRow) {
  const itemId = String(ev.payload.itemId ?? "");
  const kind = String(ev.payload.kind ?? "");
  if (!itemId || (kind !== "finished" && kind !== "low")) return;
  const item = (await sql.query<{ name: string; ingredient_id: string | null; category: string }>(
    `select name, ingredient_id, category from public.inventory_items where id = $1`, [itemId])).rows[0];
  if (!item) return;
  await sql.query(
    `insert into public.action_proposals(owner_user_id, household_id, origin, rule_code, event_id, summary, changes, risk, idempotency_key, created_by)
     values ($1,$2,'rule','inventory.update_shortfalls',$3,$4,$5,'A1',$6,$7) on conflict (idempotency_key) do nothing`,
    [ev.owner_user_id, ev.household_id, ev.id,
     `${item.name} está ${kind === "finished" ? "agotado" : "bajo"}. ¿Añadirlo a la lista de la compra?`,
     JSON.stringify([{ op: "list.add_item", name: item.name, ingredientId: item.ingredient_id, category: item.category }]),
     `shortfall:${itemId}:${ev.id}`, ctx.userId]);
}

async function recordAutoApplied(sql: Sql, ctx: Ctx, ev: DomainEventRow, rule: string, risk: string, summary: string, result: object) {
  const p = (await sql.query<{ id: string }>(
    `insert into public.action_proposals(owner_user_id, household_id, origin, rule_code, event_id, summary, changes, risk, status, idempotency_key, created_by, decided_at)
     values ($1,$2,'rule',$3,$4,$5,'[]',$6,'auto_applied',$7,$8, now()) on conflict (idempotency_key) do nothing returning id`,
    [ev.owner_user_id, ev.household_id, rule, ev.id, summary, risk, `${rule}:${ev.id}`, ctx.userId])).rows[0];
  if (p) await sql.query(`insert into public.action_executions(proposal_id, actor_user_id, status, result) values ($1,$2,'succeeded',$3)`,
    [p.id, ctx.userId, JSON.stringify(result)]);
}

export const RULES: Rule[] = [
  { code: "meal_plan.sync_shopping", on: ["MealPlanConfirmed", "MealPlanUpdated", "InventoryItemUpdated"], run: async (sql, ctx, ev) => {
      if (ev.type === "InventoryItemUpdated") {
        // El inventario cambia lo que hay que comprar para los planes confirmados del mismo ámbito.
        const plans = (await sql.query<{ id: string }>(
          `select id from public.meal_plans where status = 'confirmed'
             and ((household_id is not null and household_id = $1) or (owner_user_id is not null and owner_user_id = $2))`,
          [ev.household_id, ev.owner_user_id])).rows;
        for (const p of plans) await syncShoppingFromPlan(sql, ctx, { ...ev, payload: { planId: p.id } });
        return;
      }
      await syncShoppingFromPlan(sql, ctx, ev);
    } },
  { code: "calendar.detect_conflicts", on: ["CalendarEventCreated", "CalendarEventUpdated"], run: detectConflicts },
  { code: "inventory.update_shortfalls", on: ["InventoryItemUpdated"], run: inventoryShortfalls },
];

/**
 * Procesa los eventos pendientes visibles para el usuario. Cada (regla, evento) va en su propia transacción:
 * un fallo de una regla no revierte el cambio de negocio ni bloquea otras reglas.
 */
export async function dispatchPending(db: Database, userId: string, limit = 50): Promise<{ processed: number; failed: number }> {
  const ctx: Ctx = { userId };
  const events = await db.asUser(userId, (sql) => sql.query<DomainEventRow>(
    `select id, type, owner_user_id, household_id, payload, depth, actor_user_id from public.domain_events
     where processed_at is null and actor_user_id = $1 order by occurred_at limit $2`, [userId, limit]));
  let processed = 0, failed = 0;
  for (const ev of events.rows) {
    for (const rule of RULES.filter((r) => r.on.includes(ev.type))) {
      if (ev.depth > MAX_DEPTH) continue;
      try {
        await db.asUser(userId, async (sql) => {
          const claimed = await sql.query(
            `insert into public.processed_events(rule_code, event_id) values ($1,$2) on conflict do nothing returning event_id`, [rule.code, ev.id]);
          if (!claimed.rows.length) return; // ya procesado (idempotencia)
          await rule.run(sql, ctx, ev);
        });
      } catch (e) {
        failed++;
        console.error(JSON.stringify({ level: "error", msg: "life_sync.rule_failed", rule: rule.code, eventId: ev.id, error: String(e) }));
      }
    }
    await db.asUser(userId, (sql) => sql.query(`update public.domain_events set processed_at = now() where id = $1`, [ev.id]));
    processed++;
  }
  return { processed, failed };
}

// ───────── Decisiones del usuario sobre propuestas ─────────
export interface ProposalRow { id: string; summary: string; risk: string; status: string; rule_code: string | null; created_at: string; changes: unknown[] }

export async function listProposals(sql: Sql, status: "pending" | "recent" = "pending"): Promise<ProposalRow[]> {
  return (await sql.query<ProposalRow>(
    status === "pending"
      ? `select id, summary, risk, status, rule_code, created_at::text, changes from public.action_proposals where status = 'pending' order by created_at desc limit 20`
      : `select id, summary, risk, status, rule_code, created_at::text, changes from public.action_proposals where status <> 'pending' order by created_at desc limit 20`)).rows;
}

/**
 * Acepta o rechaza una propuesta. `selected` (índices de `changes`) permite aceptar solo una parte:
 * la propuesta queda como partially_accepted. Todo se ejecuta en una transacción: o se aplica todo lo
 * elegido o nada.
 */
export async function decideProposal(db: Database, userId: string, proposalId: string, accept: boolean, selected?: number[]) {
  const ctx: Ctx = { userId };
  await db.asUser(userId, async (sql) => {
    const p = (await sql.query<{ id: string; changes: { op: string; [k: string]: unknown }[]; status: string; owner_user_id: string | null; household_id: string | null; event_id: string | null }>(
      `select id, changes, status, owner_user_id, household_id, event_id from public.action_proposals where id = $1 for update`, [proposalId])).rows[0];
    if (!p || p.status !== "pending") return;
    if (!accept) {
      await sql.query(`update public.action_proposals set status = 'rejected', decided_at = now(), decided_by = $2 where id = $1`, [p.id, userId]);
      return;
    }
    const results: unknown[] = [];
    const undo: Record<string, unknown>[] = [];
    const chosen = selected ? p.changes.filter((_, i) => selected.includes(i)) : p.changes;
    if (!chosen.length) throw new DomainError("VALIDATION_FAILED", "NOTHING_SELECTED");
    for (const ch of chosen) {
      if (ASSISTANT_OPS.has(ch.op)) {
        const r = await applyAssistantChange(sql, ctx, ch);
        results.push(r.result);
        undo.push(...r.undo);
        continue;
      }
      if (ch.op === "calendar.move") {
        await sql.query(`update public.calendar_events set starts_at = $2, ends_at = $3 where id = $1`, [ch.eventId, ch.startsAt, ch.endsAt]);
        // Evento con causalidad y profundidad: la regla de conflictos lo verá con depth+1 (sin bucles infinitos).
        await emit(sql, ctx, "CalendarEventUpdated", { owner_user_id: p.owner_user_id, household_id: p.household_id },
          { eventId: ch.eventId, startsAt: ch.startsAt, endsAt: ch.endsAt }, { causationId: p.event_id, depth: 1, actorKind: "rule" });
        const prev = ch.prev as { startsAt: string; endsAt: string } | undefined;
        if (prev) undo.push({ op: "calendar.move", eventId: ch.eventId, startsAt: prev.startsAt, endsAt: prev.endsAt, expectStartsAt: ch.startsAt });
        results.push({ op: ch.op, ok: true });
      } else if (ch.op === "list.add_item") {
        const list = (await sql.query<{ id: string }>(
          `select id from public.lists where status = 'active' and list_type = 'grocery'
             and ((household_id is not null and household_id = $1) or (owner_user_id is not null and owner_user_id = $2))
           order by created_at desc limit 1`, [p.household_id, p.owner_user_id])).rows[0]
          ?? (await sql.query<{ id: string }>(
            `insert into public.lists(owner_user_id, household_id, title, list_type, created_by) values ($1,$2,'Compra','grocery',$3) returning id`,
            [p.owner_user_id, p.household_id, userId])).rows[0]!;
        const item = (await sql.query<{ id: string }>(
          `insert into public.list_items(list_id, name, ingredient_id, category, origin, origin_ref, created_by) values ($1,$2,$3,$4,'rule',$5,$6) returning id`,
          [list.id, ch.name, ch.ingredientId ?? null, ch.category ?? "other", p.id, userId])).rows[0]!;
        undo.push({ op: "list.remove_item", itemId: item.id });
        results.push({ op: ch.op, ok: true, listId: list.id });
      }
    }
    await sql.query(`update public.action_proposals set status = $3, decided_at = now(), decided_by = $2 where id = $1`,
      [p.id, userId, chosen.length < p.changes.length ? "partially_accepted" : "accepted"]);
    await supersedeResolvedConflicts(sql);
    await sql.query(
      `insert into public.action_executions(proposal_id, actor_user_id, status, result, undo_payload, undo_expires_at)
       values ($1,$2,'succeeded',$3,$4, now() + ($5 || ' hours')::interval)`,
      [p.id, userId, JSON.stringify(results), undo.length ? JSON.stringify(undo) : null, String(UNDO_WINDOW_HOURS)]);
  });
}

// ───────── Deshacer ─────────
/** Ventana durante la que una propuesta aceptada se puede deshacer. */
export const UNDO_WINDOW_HOURS = 24;

export interface UndoableRow { id: string; summary: string; decided_at: string; undo_expires_at: string }

export async function listUndoable(sql: Sql): Promise<UndoableRow[]> {
  return (await sql.query<UndoableRow>(
    `select p.id, p.summary, p.decided_at::text, x.undo_expires_at::text
     from public.action_proposals p
     join lateral (select undo_expires_at, undo_payload from public.action_executions x
                   where x.proposal_id = p.id and x.status = 'succeeded' order by x.created_at desc limit 1) x on true
     where p.status in ('accepted','partially_accepted') and x.undo_payload is not null and x.undo_expires_at > now()
     order by p.decided_at desc limit 10`)).rows;
}

/**
 * Revierte una propuesta aceptada usando el undo_payload guardado al ejecutarla.
 * Si el dato cambió después (p. ej. el usuario movió el evento a mano), no se pisa: CONFLICT.
 * No se emiten eventos: deshacer es una decisión explícita y no debe volver a disparar la misma propuesta.
 */
export async function undoProposal(db: Database, userId: string, proposalId: string) {
  await db.asUser(userId, async (sql) => {
    const p = (await sql.query<{ id: string; status: string }>(
      `select id, status from public.action_proposals where id = $1 for update`, [proposalId])).rows[0];
    if (!p) throw new DomainError("NOT_FOUND");
    if (p.status !== "accepted" && p.status !== "partially_accepted") throw new DomainError("BUSINESS_RULE", "UNDO_UNAVAILABLE");
    const x = (await sql.query<{ undo_payload: { op: string; [k: string]: unknown }[] | null; expired: boolean }>(
      `select undo_payload, coalesce(undo_expires_at <= now(), true) as expired from public.action_executions
       where proposal_id = $1 and status = 'succeeded' order by created_at desc limit 1`, [p.id])).rows[0];
    if (!x?.undo_payload || x.expired) throw new DomainError("BUSINESS_RULE", "UNDO_UNAVAILABLE");
    const results: unknown[] = [];
    for (const u of x.undo_payload) {
      const assistant = await undoAssistantChange(sql, { userId }, u);
      if (assistant) { results.push(assistant); continue; }
      if (u.op === "calendar.move") {
        const cur = (await sql.query<{ starts_at: string }>(
          `select starts_at::text from public.calendar_events where id = $1 for update`, [u.eventId])).rows[0];
        if (!cur) { results.push({ op: u.op, skipped: "deleted" }); continue; }
        if (new Date(cur.starts_at).getTime() !== new Date(String(u.expectStartsAt)).getTime()) throw new DomainError("CONFLICT", "EVENT_CHANGED");
        await sql.query(`update public.calendar_events set starts_at = $2, ends_at = $3 where id = $1`, [u.eventId, u.startsAt, u.endsAt]);
        results.push({ op: u.op, ok: true });
      } else if (u.op === "list.remove_item") {
        const r = await sql.query(`delete from public.list_items where id = $1 and completed_at is null returning id`, [u.itemId]);
        results.push({ op: u.op, ok: r.rows.length > 0 });
      }
    }
    await sql.query(`update public.action_proposals set status = 'undone', decided_at = now(), decided_by = $2 where id = $1`, [p.id, userId]);
    await sql.query(`insert into public.action_executions(proposal_id, actor_user_id, status, result) values ($1,$2,'undone',$3)`,
      [p.id, userId, JSON.stringify(results)]);
  });
}

/** Marca como superadas las propuestas de conflicto cuyo evento ya no se solapa con nada. */
async function supersedeResolvedConflicts(sql: Sql) {
  const pending = (await sql.query<{ id: string; event_id: string }>(
    `select p.id, c->>'eventId' as event_id from public.action_proposals p, jsonb_array_elements(p.changes) c
     where p.status = 'pending' and p.rule_code = 'calendar.detect_conflicts'`)).rows;
  for (const pr of pending) {
    const e = (await sql.query<{ starts_at: string; ends_at: string }>(
      `select starts_at::text, ends_at::text from public.calendar_events where id = $1`, [pr.event_id])).rows[0];
    const still = e ? (await findOverlaps(sql, new Date(e.starts_at).toISOString(), new Date(e.ends_at).toISOString(), pr.event_id)).length > 0 : false;
    if (!still) await sql.query(`update public.action_proposals set status = 'superseded', decided_at = now() where id = $1`, [pr.id]);
  }
}
