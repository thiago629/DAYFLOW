import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { emit } from "../life-sync/events";
import { categorize } from "./lists";
import { one, optionalDate, optionalText, scopeCols, scopeSchema, uuid, type Ctx } from "./common";

export const inventoryInput = z.object({
  scope: scopeSchema,
  name: z.string().trim().min(1).max(80),
  locationId: z.string().optional().transform((v) => v || null).pipe(uuid.nullable()),
  quantity: z.string().optional().transform((v) => (v ? Number(v.replace(",", ".")) : null))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Cantidad inválida"),
  unit: z.enum(["g", "ml", "ud"]).optional(),
  expiryDate: optionalDate,
  notes: optionalText(200),
});

export interface InventoryRow {
  id: string; name: string; quantity: string | null; unit: string | null; quantity_status: string;
  expiry_date: string | null; state: string; location_id: string | null; location_name: string | null;
  category: string; household_id: string | null; source: string; days_to_expiry: number | null;
}

/** Busca el ingrediente del catálogo cuyo nombre coincide (exacto, sin mayúsculas) para conectar con recetas y listas. */
async function matchIngredient(sql: Sql, name: string): Promise<{ id: string; category: string } | null> {
  const r = await sql.query<{ id: string; category: string }>(
    `select id, category from public.ingredients where lower(name) = lower($1) limit 1`, [name.trim()]);
  return r.rows[0] ?? null;
}

export async function addInventoryItem(sql: Sql, ctx: Ctx, input: unknown): Promise<string> {
  const d = inventoryInput.parse(input);
  const [owner, hh] = scopeCols(ctx, d.scope);
  const hasQty = d.quantity !== null;
  if (hasQty && !d.unit) throw new DomainError("VALIDATION_FAILED", "UNIT_REQUIRED");
  const ing = await matchIngredient(sql, d.name);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.inventory_items(owner_user_id, household_id, location_id, name, ingredient_id, category, quantity, unit,
       quantity_status, expiry_date, expiry_status, notes, source, confirmed_at, confirmed_by, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'manual',now(),$13,$13) returning id`,
    [owner, hh, d.locationId, d.name, ing?.id ?? null, ing?.category ?? categorize(d.name), hasQty ? d.quantity : null,
     hasQty ? d.unit : null, hasQty ? "confirmed" : "unknown", d.expiryDate, d.expiryDate ? "known" : "unknown", d.notes, ctx.userId]));
  await sql.query(`insert into public.inventory_movements(item_id, kind, delta, unit, created_by) values ($1,'add',$2,$3,$4)`,
    [r.id, hasQty ? d.quantity : null, hasQty ? d.unit : null, ctx.userId]);
  await emit(sql, ctx, "InventoryItemUpdated", { owner_user_id: owner, household_id: hh }, { itemId: r.id, kind: "add" });
  return r.id;
}

/** Ajusta la cantidad confirmada (positiva o negativa). Nunca inventa cantidad si era desconocida. */
export async function adjustInventory(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({ itemId: uuid, quantity: z.coerce.number().min(0).max(1_000_000), unit: z.enum(["g", "ml", "ud"]) }).parse(input);
  const prev = await one(sql.query<{ quantity: string | null; owner_user_id: string | null; household_id: string | null }>(
    `select quantity::text, owner_user_id, household_id from public.inventory_items where id = $1`, [d.itemId]));
  await sql.query(
    `update public.inventory_items set quantity = $2, unit = $3, quantity_status = 'confirmed',
       state = case when $2 = 0 then 'finished' else 'available' end, confirmed_at = now(), confirmed_by = $4, updated_at = now()
     where id = $1`, [d.itemId, d.quantity, d.unit, ctx.userId]);
  const delta = prev.quantity === null ? null : d.quantity - Number(prev.quantity);
  await sql.query(`insert into public.inventory_movements(item_id, kind, delta, unit, created_by) values ($1,'adjust',$2,$3,$4)`,
    [d.itemId, delta, d.unit, ctx.userId]);
  await emit(sql, ctx, "InventoryItemUpdated", prev, { itemId: d.itemId, kind: "adjust" });
}

export async function setInventoryState(sql: Sql, ctx: Ctx, itemId: string, state: "available" | "low" | "finished" | "discarded") {
  const r = await one(sql.query<{ owner_user_id: string | null; household_id: string | null }>(
    `update public.inventory_items set state = $2, updated_at = now() where id = $1 returning owner_user_id, household_id`,
    [uuid.parse(itemId), state]));
  await sql.query(`insert into public.inventory_movements(item_id, kind, created_by) values ($1,$2,$3)`,
    [itemId, state === "discarded" ? "discard" : "consume", ctx.userId]);
  await emit(sql, ctx, "InventoryItemUpdated", r, { itemId, kind: state });
}

export async function deleteInventoryItem(sql: Sql, ctx: Ctx, itemId: string) {
  const r = await sql.query<{ owner_user_id: string | null; household_id: string | null }>(
    `delete from public.inventory_items where id = $1 returning owner_user_id, household_id`, [uuid.parse(itemId)]);
  if (!r.rows[0]) throw new DomainError("NOT_FOUND");
  await emit(sql, ctx, "InventoryItemUpdated", r.rows[0], { itemId, kind: "delete" });
}

export async function listInventory(sql: Sql, _ctx: Ctx, scope: "all" | string = "all"): Promise<InventoryRow[]> {
  return (await sql.query<InventoryRow>(
    `select i.id, i.name, i.quantity::text, i.unit, i.quantity_status, i.expiry_date::text, i.state, i.location_id,
            l.name as location_name, i.category, i.household_id, i.source,
            case when i.expiry_date is null then null else (i.expiry_date - current_date) end as days_to_expiry
     from public.inventory_items i left join public.inventory_locations l on l.id = i.location_id
     where i.state in ('available','low') and ($1 = 'all' or i.household_id::text = $1 or ($1 = 'personal' and i.owner_user_id is not null))
     order by l.name nulls last, i.name`, [scope])).rows;
}

export async function listLocations(sql: Sql, _ctx: Ctx) {
  return (await sql.query<{ id: string; name: string; kind: string; household_id: string | null }>(
    `select id, name, kind, household_id from public.inventory_locations order by name`)).rows;
}

export async function createLocation(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({ scope: scopeSchema, name: z.string().trim().min(1).max(40), kind: z.enum(["fridge", "freezer", "pantry", "cupboard", "custom"]) }).parse(input);
  const [owner, hh] = scopeCols(ctx, d.scope);
  await sql.query(`insert into public.inventory_locations(owner_user_id, household_id, name, kind, created_by) values ($1,$2,$3,$4,$5)`,
    [owner, hh, d.name, d.kind, ctx.userId]);
}
