import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { emit } from "../life-sync/events";
import { addDays, one, scopeCols, scopeSchema, uuid, type Ctx } from "./common";

export const ALLERGEN_DISCLAIMER =
  "DAYFLOW filtra recetas según las alergias registradas, pero no sustituye la lectura de etiquetas ni el consejo médico. " +
  "Comprueba siempre los ingredientes de los productos que compres: pueden variar según marca o contener trazas.";

export const SLOT_LABELS = { breakfast: "Desayuno", lunch: "Comida", snack: "Merienda", dinner: "Cena" } as const;
export type Slot = keyof typeof SLOT_LABELS;

export interface RecipeCandidate {
  id: string; title: string; servings: number; prep_min: number; meal_types: string[];
  allergens: string[];            // contains + may_contain
  partial_data: boolean;          // algún ingrediente con datos de alérgenos incompletos
  est_cost_minor_per_serving: number | null;
}

/** Recetas visibles con sus alérgenos agregados y coste estimado por ración. */
export async function recipeCatalog(sql: Sql): Promise<RecipeCandidate[]> {
  return (await sql.query<RecipeCandidate>(
    `select r.id, r.title, r.servings, r.prep_min, r.meal_types,
            coalesce((select array_agg(distinct ia.allergen_code) from public.recipe_ingredients ri
                      join public.ingredient_allergens ia on ia.ingredient_id = ri.ingredient_id
                      where ri.recipe_id = r.id), '{}') as allergens,
            coalesce((select bool_or(i.allergen_data_status <> 'complete') from public.recipe_ingredients ri
                      join public.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = r.id), true) as partial_data,
            (select case when bool_and(i.est_price_minor_per_unit is not null)
                         then round(sum(ri.quantity * i.est_price_minor_per_unit) / r.servings)::int end
             from public.recipe_ingredients ri join public.ingredients i on i.id = ri.ingredient_id
             where ri.recipe_id = r.id) as est_cost_minor_per_serving
     from public.recipes r
     where exists (select 1 from public.recipe_ingredients ri where ri.recipe_id = r.id)
     order by r.title`)).rows.map((r) => ({ ...r, partial_data: Boolean(r.partial_data) }));
}

/**
 * Alérgenos que el plan debe excluir: los del usuario y, si el plan es de hogar,
 * los de miembros que comparten su dieta y los de perfiles dependientes del hogar.
 * La RLS ya limita lo que se puede leer; aquí solo se agrega.
 */
export async function excludedAllergens(sql: Sql, ctx: Ctx, householdId: string | null): Promise<string[]> {
  const r = await sql.query<{ allergen_code: string }>(
    `select distinct d.allergen_code from public.dietary_restrictions d
     left join public.dependent_profiles dp on dp.id = d.dependent_id
     where d.allergen_code is not null and d.kind in ('allergy','intolerance') and (
       d.user_id = $1
       or ($2::uuid is not null and d.user_id in (select m.user_id from public.household_memberships m where m.household_id = $2 and m.status = 'active'))
       or ($2::uuid is not null and dp.household_id = $2))`, [ctx.userId, householdId]);
  return r.rows.map((x) => x.allergen_code);
}

/** Filtro duro: una receta con cualquier alérgeno excluido (contains o may_contain) NUNCA se propone. */
export function filterSafe(recipes: RecipeCandidate[], excluded: string[]): RecipeCandidate[] {
  const ex = new Set(excluded);
  return recipes.filter((r) => !r.allergens.some((a) => ex.has(a)));
}

/**
 * Planificador determinista (sin IA): reparte recetas seguras por franjas evitando repetir
 * la misma receta en días consecutivos y priorizando las más baratas si hay presupuesto.
 * `seed` permite variedad reproducible.
 */
export function buildPlan(
  safe: RecipeCandidate[], startDate: string, days: number, slots: Slot[], seed: number, preferCheap: boolean,
): { date: string; slot: Slot; recipeId: string }[] {
  const rand = mulberry32(seed);
  const out: { date: string; slot: Slot; recipeId: string }[] = [];
  const lastUsed = new Map<string, number>();
  for (let d = 0; d < days; d++) {
    const date = addDays(startDate, d);
    for (const slot of slots) {
      const pool = safe.filter((r) => r.meal_types.includes(slot));
      if (!pool.length) continue;
      const scored = pool
        .map((r) => {
          const gap = lastUsed.has(r.id) ? d - lastUsed.get(r.id)! : 99;
          const repeatPenalty = gap === 0 ? 1000 : gap === 1 ? 50 : gap < 3 ? 10 : 0;
          const cost = preferCheap && r.est_cost_minor_per_serving ? r.est_cost_minor_per_serving / 100 : 0;
          return { r, score: repeatPenalty + cost + rand() * 5 };
        })
        .sort((a, b) => a.score - b.score);
      const pick = scored[0]!.r;
      lastUsed.set(pick.id, d);
      out.push({ date, slot, recipeId: pick.id });
    }
  }
  return out;
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const planInput = z.object({
  scope: scopeSchema,
  name: z.string().trim().min(1).max(80).default("Plan semanal"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.coerce.number().int().min(1).max(14).default(7),
  adults: z.coerce.number().int().min(0).max(20).default(2),
  children: z.coerce.number().int().min(0).max(20).default(0),
  budget: z.string().optional().transform((v) => (v ? Math.round(Number(v.replace(",", ".")) * 100) : null))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Presupuesto inválido"),
  slots: z.array(z.enum(["breakfast", "lunch", "snack", "dinner"])).min(1).default(["lunch", "dinner"]),
  seed: z.coerce.number().int().optional(),
});

/** Raciones efectivas: un niño cuenta como 0,5 raciones de adulto (aproximación documentada). */
export const effectiveServings = (adults: number, children: number) => Math.max(1, adults + children * 0.5);

export async function createMealPlan(sql: Sql, ctx: Ctx, input: unknown): Promise<{ planId: string; skippedSlots: number; excluded: string[] }> {
  const d = planInput.parse(input);
  const [owner, hh] = scopeCols(ctx, d.scope);
  const excluded = await excludedAllergens(sql, ctx, hh);
  const safe = filterSafe(await recipeCatalog(sql), excluded);
  if (!safe.length) throw new DomainError("BUSINESS_RULE", "NO_SAFE_RECIPES");
  const items = buildPlan(safe, d.startDate, d.days, d.slots, d.seed ?? Date.now() % 100000, d.budget !== null);
  const servings = effectiveServings(d.adults, d.children);
  const plan = await one(sql.query<{ id: string }>(
    `insert into public.meal_plans(owner_user_id, household_id, name, start_date, days, adults, children, budget_minor, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [owner, hh, d.name, d.startDate, d.days, d.adults, d.children, d.budget, ctx.userId]));
  for (const it of items) {
    await sql.query(`insert into public.meal_plan_items(plan_id, date, slot, recipe_id, servings) values ($1,$2,$3,$4,$5)`,
      [plan.id, it.date, it.slot, it.recipeId, servings]);
  }
  await emit(sql, ctx, "MealPlanCreated", { owner_user_id: owner, household_id: hh }, { planId: plan.id });
  return { planId: plan.id, skippedSlots: d.days * d.slots.length - items.length, excluded };
}

export interface PlanItemRow { id: string; date: string; slot: Slot; recipe_id: string; title: string; servings: string; prep_min: number; allergens: string[]; partial_data: boolean }

export async function getMealPlan(sql: Sql, _ctx: Ctx, planId: string) {
  const plan = await one(sql.query<{ id: string; name: string; start_date: string; days: number; adults: number; children: number;
    budget_minor: number | null; status: string; version: number; household_id: string | null; owner_user_id: string | null }>(
    `select id, name, start_date::text, days, adults, children, budget_minor, status, version, household_id, owner_user_id
     from public.meal_plans where id = $1`, [uuid.parse(planId)]));
  const catalog = new Map((await recipeCatalog(sql)).map((r) => [r.id, r]));
  const rows = (await sql.query<{ id: string; date: string; slot: Slot; recipe_id: string; title: string; servings: string; prep_min: number }>(
    `select pi.id, pi.date::text, pi.slot, pi.recipe_id, r.title, pi.servings::text, r.prep_min
     from public.meal_plan_items pi join public.recipes r on r.id = pi.recipe_id
     where pi.plan_id = $1 order by pi.date,
       array_position(array['breakfast','lunch','snack','dinner'], pi.slot)`, [planId])).rows;
  const items: PlanItemRow[] = rows.map((r) => ({ ...r, allergens: catalog.get(r.recipe_id)?.allergens ?? [], partial_data: catalog.get(r.recipe_id)?.partial_data ?? true }));
  const estCost = items.reduce((s, it) => {
    const c = catalog.get(it.recipe_id)?.est_cost_minor_per_serving;
    return c == null ? s : s + c * Number(it.servings);
  }, 0);
  return { plan, items, estCostMinor: Math.round(estCost) };
}

export async function listMealPlans(sql: Sql, _ctx: Ctx) {
  return (await sql.query<{ id: string; name: string; start_date: string; days: number; status: string; household_id: string | null }>(
    `select id, name, start_date::text, days, status, household_id from public.meal_plans where status <> 'archived' order by start_date desc limit 20`)).rows;
}

/** Cambia la receta de una franja. Revalida alérgenos en servidor: nunca se acepta una receta insegura. */
export async function swapPlanItem(sql: Sql, ctx: Ctx, itemId: string, recipeId: string) {
  const it = await one(sql.query<{ plan_id: string; household_id: string | null; owner_user_id: string | null }>(
    `select pi.plan_id, p.household_id, p.owner_user_id from public.meal_plan_items pi join public.meal_plans p on p.id = pi.plan_id where pi.id = $1`,
    [uuid.parse(itemId)]));
  const excluded = await excludedAllergens(sql, ctx, it.household_id);
  const recipe = (await recipeCatalog(sql)).find((r) => r.id === uuid.parse(recipeId));
  if (!recipe) throw new DomainError("NOT_FOUND");
  if (filterSafe([recipe], excluded).length === 0) throw new DomainError("BUSINESS_RULE", "ALLERGEN_CONFLICT");
  await sql.query(`update public.meal_plan_items set recipe_id = $2 where id = $1`, [itemId, recipe.id]);
  await sql.query(`update public.meal_plans set version = version + 1 where id = $1`, [it.plan_id]);
  await emit(sql, ctx, "MealPlanUpdated", it, { planId: it.plan_id });
}

export async function confirmMealPlan(sql: Sql, ctx: Ctx, planId: string) {
  const p = await one(sql.query<{ household_id: string | null; owner_user_id: string | null }>(
    `update public.meal_plans set status = 'confirmed', version = version + 1 where id = $1 and status = 'draft' returning household_id, owner_user_id`,
    [uuid.parse(planId)]));
  await emit(sql, ctx, "MealPlanConfirmed", p, { planId });
}

export async function archiveMealPlan(sql: Sql, _ctx: Ctx, planId: string) {
  await one(sql.query(`update public.meal_plans set status = 'archived' where id = $1 returning id`, [uuid.parse(planId)]));
}

export interface Requirement { ingredient_id: string; name: string; category: string; unit: string; required: number; in_stock: number; to_buy: number; est_price_minor: number | null }

/**
 * Necesidades del plan = Σ (cantidad receta × raciones plan / raciones receta), consolidadas por ingrediente+unidad,
 * menos el inventario CONFIRMADO (cantidades estimadas o desconocidas no se descuentan).
 */
export async function planRequirements(sql: Sql, planId: string): Promise<Requirement[]> {
  return (await sql.query<Requirement>(
    `with need as (
       select ri.ingredient_id, ri.unit, sum(ri.quantity * pi.servings / r.servings) as required
       from public.meal_plan_items pi
       join public.recipes r on r.id = pi.recipe_id
       join public.recipe_ingredients ri on ri.recipe_id = r.id
       where pi.plan_id = $1 group by ri.ingredient_id, ri.unit),
     plan as (select household_id, owner_user_id from public.meal_plans where id = $1),
     stock as (
       select inv.ingredient_id, inv.unit, sum(inv.quantity) as qty
       from public.inventory_items inv, plan
       where inv.quantity_status = 'confirmed' and inv.state in ('available','low') and inv.ingredient_id is not null
         and ((plan.household_id is not null and inv.household_id = plan.household_id)
           or (plan.owner_user_id is not null and inv.owner_user_id = plan.owner_user_id))
       group by inv.ingredient_id, inv.unit)
     select n.ingredient_id, i.name, i.category, n.unit,
            round(n.required, 1)::float8 as required,
            coalesce(s.qty, 0)::float8 as in_stock,
            greatest(round(n.required - coalesce(s.qty, 0), 1), 0)::float8 as to_buy,
            case when i.est_price_minor_per_unit is null then null
                 else round(greatest(n.required - coalesce(s.qty, 0), 0) * i.est_price_minor_per_unit)::int end as est_price_minor
     from need n join public.ingredients i on i.id = n.ingredient_id
     left join stock s on s.ingredient_id = n.ingredient_id and s.unit = n.unit
     order by i.category, i.name`, [uuid.parse(planId)])).rows;
}
