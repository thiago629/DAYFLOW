import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { emit } from "../life-sync/events";
import { assertMember, one, optionalText, scopeCols, scopeSchema, uuid, type Ctx } from "./common";

export const LIST_TYPES = {
  grocery: "Supermercado", pharmacy: "Farmacia", household: "Casa", cleaning: "Limpieza", travel: "Viaje",
  packing: "Maleta", study: "Estudios", work: "Trabajo", errands: "Recados", personal: "Compras personales",
  event: "Evento", custom: "Personalizada",
} as const;

export const CATEGORY_LABELS: Record<string, string> = {
  produce: "Fruta y verdura", dairy_eggs: "Lácteos y huevos", meat_fish: "Carne y pescado", bakery: "Panadería",
  pantry: "Despensa", frozen: "Congelados", drinks: "Bebidas", cleaning: "Limpieza", hygiene: "Higiene",
  pharmacy: "Farmacia", other: "Otros",
};

// Diccionario simple de autocategorización (reglas antes que IA: coste cero y predecible).
const KEYWORDS: [RegExp, string][] = [
  [/\b(leche|yogur|queso|huevo|mantequilla|nata|kéfir)/i, "dairy_eggs"],
  [/\b(pollo|ternera|cerdo|carne|pescado|merluza|salmón|salmon|atún|gamba|jamón|pavo)/i, "meat_fish"],
  [/\b(pan|baguette|bollería|croissant|tortillas? de trigo)/i, "bakery"],
  [/\b(manzana|plátano|platano|naranja|tomate|lechuga|cebolla|ajo|patata|zanahoria|pimiento|fruta|verdura|limón|limon|fresa|aguacate|calabacín|espinaca|pepino)/i, "produce"],
  [/\b(congelad|helado|pizza)/i, "frozen"],
  [/\b(agua|zumo|refresco|cerveza|vino|café|cafe|té)\b/i, "drinks"],
  [/\b(detergente|lejía|lejia|suavizante|friegasuelos|lavavajillas|bayeta|estropajo|basura)/i, "cleaning"],
  [/\b(champú|champu|gel|desodorante|pasta de dientes|cepillo|papel higiénico|papel higienico|compresa|pañal)/i, "hygiene"],
  [/\b(paracetamol|ibuprofeno|tiritas|vendas|termómetro|medicina|jarabe)/i, "pharmacy"],
  [/\b(arroz|pasta|macarrones|espagueti|harina|azúcar|azucar|sal|aceite|lentejas|garbanzos|alubias|atún en lata|conserva|galletas|cereales|avena|caldo)/i, "pantry"],
];

export function categorize(name: string): string {
  for (const [re, cat] of KEYWORDS) if (re.test(name)) return cat;
  return "other";
}

export interface ParsedItem { name: string; quantity: number | null; unit: string | null; category: string }

/** "leche, 2 kg de arroz y pan" → items. Determinista, sin IA. */
export function parseItems(text: string): ParsedItem[] {
  return text
    .split(/[,;\n]+|\s+y\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((raw) => {
      const m = raw.match(/^(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|l|litros?|ml|ud|uds|unidades?|x)?\.?\s+(?:de\s+)?(.+)$/i);
      let quantity: number | null = null;
      let unit: string | null = null;
      let name = raw;
      if (m) {
        quantity = Number(m[1]!.replace(",", "."));
        const u = (m[2] ?? "ud").toLowerCase();
        name = m[3]!;
        if (/^k/.test(u)) { unit = "g"; quantity *= 1000; }
        else if (/^g/.test(u)) unit = "g";
        else if (/^l/.test(u)) { unit = "ml"; quantity *= 1000; }
        else if (u === "ml") unit = "ml";
        else unit = "ud";
      }
      name = name.charAt(0).toUpperCase() + name.slice(1);
      return { name: name.slice(0, 80), quantity, unit, category: categorize(name) };
    });
}

export const listInput = z.object({
  scope: scopeSchema,
  title: z.string().trim().min(1).max(80),
  listType: z.enum(Object.keys(LIST_TYPES) as [keyof typeof LIST_TYPES, ...(keyof typeof LIST_TYPES)[]]).default("grocery"),
});

export async function createList(sql: Sql, ctx: Ctx, input: unknown, linkedPlanId: string | null = null): Promise<string> {
  const d = listInput.parse(input);
  const [owner, hh] = scopeCols(ctx, d.scope);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.lists(owner_user_id, household_id, title, list_type, linked_plan_id, created_by)
     values ($1,$2,$3,$4,$5,$6) returning id`, [owner, hh, d.title, d.listType, linkedPlanId, ctx.userId]));
  await emit(sql, ctx, "ShoppingListCreated", { owner_user_id: owner, household_id: hh }, { listId: r.id });
  return r.id;
}

export interface ListSummary { id: string; title: string; list_type: string; status: string; household_id: string | null; open_count: number; done_count: number; linked_plan_id: string | null }

export async function listLists(sql: Sql, _ctx: Ctx, status: "active" | "archived" = "active"): Promise<ListSummary[]> {
  return (await sql.query<ListSummary>(
    `select l.id, l.title, l.list_type, l.status, l.household_id, l.linked_plan_id,
            count(i.id) filter (where i.completed_at is null)::int as open_count,
            count(i.id) filter (where i.completed_at is not null)::int as done_count
     from public.lists l left join public.list_items i on i.list_id = l.id
     where l.status = $1 group by l.id order by l.created_at desc`, [status])).rows;
}

export interface ListItemRow {
  id: string; name: string; quantity: string | null; unit: string | null; category: string; note: string | null;
  assigned_to: string | null; assignee_name: string | null; completed_at: string | null; origin: string; estimated_price_minor: number | null;
}

export async function getList(sql: Sql, _ctx: Ctx, listId: string) {
  const list = await one(sql.query<{ id: string; title: string; list_type: string; status: string; household_id: string | null; linked_plan_id: string | null }>(
    `select id, title, list_type, status, household_id, linked_plan_id from public.lists where id = $1`, [uuid.parse(listId)]));
  const items = (await sql.query<ListItemRow>(
    `select i.id, i.name, i.quantity::text, i.unit, i.category, i.note, i.assigned_to, p.display_name as assignee_name,
            i.completed_at::text, i.origin, i.estimated_price_minor
     from public.list_items i left join public.profiles p on p.id = i.assigned_to
     where i.list_id = $1 order by i.completed_at nulls first, i.category, i.position, i.created_at`, [listId])).rows;
  return { list, items };
}

export async function addItems(sql: Sql, ctx: Ctx, listId: string, text: string) {
  const id = uuid.parse(listId);
  const items = parseItems(z.string().max(2000).parse(text));
  if (!items.length) throw new DomainError("VALIDATION_FAILED");
  await one(sql.query(`select id from public.lists where id = $1`, [id]));
  const ids: string[] = [];
  for (const it of items) {
    const r = await sql.query<{ id: string }>(
      `insert into public.list_items(list_id, name, quantity, unit, category, created_by) values ($1,$2,$3,$4,$5,$6) returning id`,
      [id, it.name, it.quantity, it.unit, it.category, ctx.userId]);
    ids.push(r.rows[0]!.id);
  }
  return ids;
}

export async function toggleItem(sql: Sql, ctx: Ctx, itemId: string, done: boolean) {
  const r = await one(sql.query<{ list_id: string }>(
    `update public.list_items set completed_at = case when $2 then now() else null end,
                                  completed_by = case when $2 then $3::uuid else null end
     where id = $1 returning list_id`, [uuid.parse(itemId), done, ctx.userId]));
  if (done) {
    const l = await one(sql.query<{ owner_user_id: string | null; household_id: string | null }>(
      `select owner_user_id, household_id from public.lists where id = $1`, [r.list_id]));
    await emit(sql, ctx, "ShoppingItemCompleted", l, { listId: r.list_id, itemId });
  }
}

export async function updateItem(sql: Sql, _ctx: Ctx, input: unknown) {
  const d = z.object({
    itemId: uuid,
    note: optionalText(200),
    assignedTo: z.string().optional().transform((v) => v || null).pipe(uuid.nullable()),
  }).parse(input);
  const item = await one(sql.query<{ household_id: string | null }>(
    `select l.household_id from public.list_items i join public.lists l on l.id = i.list_id where i.id = $1`, [d.itemId]));
  if (d.assignedTo) {
    if (!item.household_id) throw new DomainError("VALIDATION_FAILED");
    await assertMember(sql, item.household_id, d.assignedTo);
  }
  await sql.query(`update public.list_items set note = $2, assigned_to = $3 where id = $1`, [d.itemId, d.note, d.assignedTo]);
}

export async function deleteItem(sql: Sql, _ctx: Ctx, itemId: string) {
  const r = await sql.query(`delete from public.list_items where id = $1 returning id`, [uuid.parse(itemId)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export async function clearCompleted(sql: Sql, _ctx: Ctx, listId: string) {
  await sql.query(`delete from public.list_items where list_id = $1 and completed_at is not null`, [uuid.parse(listId)]);
}

export async function setListStatus(sql: Sql, _ctx: Ctx, listId: string, status: "active" | "archived") {
  await one(sql.query(`update public.lists set status = $2 where id = $1 returning id`, [uuid.parse(listId), status]));
}

export async function deleteList(sql: Sql, _ctx: Ctx, listId: string) {
  const r = await sql.query(`delete from public.lists where id = $1 returning id`, [uuid.parse(listId)]);
  if (!r.rows.length) throw new DomainError("FORBIDDEN");
}

/** Pasa los items completados con ingrediente conocido al inventario (solo tras confirmación explícita del usuario). */
export async function moveCompletedToInventory(sql: Sql, ctx: Ctx, listId: string, itemIds: string[]) {
  const ids = z.array(uuid).max(200).parse(itemIds);
  if (!ids.length) return 0;
  const list = await one(sql.query<{ owner_user_id: string | null; household_id: string | null }>(
    `select owner_user_id, household_id from public.lists where id = $1`, [uuid.parse(listId)]));
  const items = (await sql.query<{ id: string; name: string; ingredient_id: string | null; quantity: string | null; unit: string | null; category: string }>(
    `select id, name, ingredient_id, quantity::text, unit, category from public.list_items
     where list_id = $1 and id = any($2::uuid[]) and completed_at is not null`, [listId, ids])).rows;
  for (const it of items) {
    const qty = it.quantity && it.unit && ["g", "ml", "ud"].includes(it.unit) ? Number(it.quantity) : null;
    const inv = await one(sql.query<{ id: string }>(
      `insert into public.inventory_items(owner_user_id, household_id, name, ingredient_id, category, quantity, unit, quantity_status,
         source, confirmed_at, confirmed_by, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'list',now(),$9,$9) returning id`,
      [list.owner_user_id, list.household_id, it.name, it.ingredient_id, it.category, qty, qty === null ? null : it.unit,
       qty === null ? "unknown" : "confirmed", ctx.userId]));
    await sql.query(`insert into public.inventory_movements(item_id, kind, delta, unit, source, created_by) values ($1,'add',$2,$3,'list',$4)`,
      [inv.id, qty, qty === null ? null : it.unit, ctx.userId]);
    await sql.query(`delete from public.list_items where id = $1`, [it.id]);
  }
  await emit(sql, ctx, "InventoryItemUpdated", list, { source: "list", count: items.length });
  return items.length;
}
