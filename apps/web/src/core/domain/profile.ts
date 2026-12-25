import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { audit, one, uuid, type Ctx } from "./common";

export const HEALTH_POLICY_VERSION = "2026-12-25";

export async function getProfile(sql: Sql, ctx: Ctx) {
  return one(sql.query<{ id: string; display_name: string; timezone: string; locale: string; share_diet_with_household: boolean }>(
    `select id, display_name, timezone, locale, share_diet_with_household from public.profiles where id = $1`, [ctx.userId]));
}

export async function updateProfile(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({
    displayName: z.string().trim().min(1).max(60),
    timezone: z.string().refine((tz) => { try { new Intl.DateTimeFormat("es", { timeZone: tz }); return true; } catch { return false; } }),
    shareDiet: z.boolean(),
  }).parse(input);
  await sql.query(`update public.profiles set display_name=$1, timezone=$2, share_diet_with_household=$3, updated_at=now() where id=$4`,
    [d.displayName, d.timezone, d.shareDiet, ctx.userId]);
}

export async function hasHealthConsent(sql: Sql, ctx: Ctx): Promise<boolean> {
  const r = await sql.query<{ granted: boolean }>(
    `select granted from public.user_consents where user_id=$1 and purpose='health_data' order by created_at desc limit 1`, [ctx.userId]);
  return r.rows[0]?.granted ?? false;
}

export async function setHealthConsent(sql: Sql, ctx: Ctx, granted: boolean) {
  await sql.query(`insert into public.user_consents(user_id, purpose, granted, policy_version) values ($1,'health_data',$2,$3)`,
    [ctx.userId, granted, HEALTH_POLICY_VERSION]);
  if (!granted) {
    // Retirar el consentimiento borra las restricciones de salud propias (alergias/intolerancias).
    await sql.query(`delete from public.dietary_restrictions where user_id = $1 and kind in ('allergy','intolerance')`, [ctx.userId]);
  }
  await audit(sql, ctx, granted ? "consent.health_granted" : "consent.health_withdrawn");
}

export const restrictionSchema = z.object({
  target: z.union([z.literal("me"), uuid]), // "me" o id de perfil dependiente
  kind: z.enum(["allergy", "intolerance", "avoid", "dislike"]),
  allergenCode: z.string().max(20).optional().transform((v) => v || null),
  label: z.string().trim().max(60).optional().transform((v) => v || ""),
});

export async function addRestriction(sql: Sql, ctx: Ctx, input: unknown) {
  const d = restrictionSchema.parse(input);
  if ((d.kind === "allergy" || d.kind === "intolerance") && !d.allergenCode && !d.label) throw new DomainError("VALIDATION_FAILED");
  let label = d.label;
  if (d.allergenCode) {
    const a = await one(sql.query<{ name_es: string }>(`select name_es from public.allergens where code=$1`, [d.allergenCode]));
    label ||= a.name_es;
  }
  if (!label) throw new DomainError("VALIDATION_FAILED");
  await sql.query(
    `insert into public.dietary_restrictions(user_id, dependent_id, kind, allergen_code, label, created_by) values ($1,$2,$3,$4,$5,$6)`,
    [d.target === "me" ? ctx.userId : null, d.target === "me" ? null : d.target, d.kind, d.allergenCode, label, ctx.userId]);
}

export async function removeRestriction(sql: Sql, _ctx: Ctx, id: string) {
  const r = await sql.query(`delete from public.dietary_restrictions where id=$1 returning id`, [uuid.parse(id)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export interface RestrictionRow { id: string; user_id: string | null; dependent_id: string | null; kind: string; allergen_code: string | null; label: string }

export async function listRestrictions(sql: Sql, _ctx: Ctx): Promise<RestrictionRow[]> {
  return (await sql.query<RestrictionRow>(
    `select id, user_id, dependent_id, kind, allergen_code, label from public.dietary_restrictions order by created_at`)).rows;
}

export async function listAllergens(sql: Sql) {
  return (await sql.query<{ code: string; name_es: string }>(`select code, name_es from public.allergens order by name_es`)).rows;
}

/** Exportación de datos personales (derecho de acceso/portabilidad). Solo lo que RLS deja ver al usuario y es suyo. */
export async function exportMyData(sql: Sql, ctx: Ctx) {
  const q = async (text: string) => (await sql.query(text, [ctx.userId])).rows;
  return {
    exported_at: new Date().toISOString(),
    profile: await q(`select * from public.profiles where id=$1`),
    consents: await q(`select purpose, granted, policy_version, created_at from public.user_consents where user_id=$1`),
    dietary_restrictions: await q(`select kind, allergen_code, label, created_at from public.dietary_restrictions where user_id=$1`),
    tasks: await q(`select * from public.tasks where owner_user_id=$1 or created_by=$1`),
    calendar_events: await q(`select * from public.calendar_events where owner_user_id=$1 or created_by=$1`),
    lists: await q(`select * from public.lists where owner_user_id=$1 or created_by=$1`),
    list_items: await q(`select * from public.list_items where created_by=$1`),
    inventory_items: await q(`select * from public.inventory_items where owner_user_id=$1 or created_by=$1`),
    meal_plans: await q(`select * from public.meal_plans where owner_user_id=$1 or created_by=$1`),
    budgets: await q(`select * from public.budgets where owner_user_id=$1 or created_by=$1`),
    expenses: await q(`select * from public.expenses where owner_user_id=$1 or created_by=$1`),
    workout_plans: await q(`select * from public.workout_plans where owner_user_id=$1`),
    workout_plan_exercises: await q(`select pe.* from public.workout_plan_exercises pe join public.workout_plans p on p.id = pe.plan_id where p.owner_user_id=$1`),
    workout_sessions: await q(`select * from public.workout_sessions where owner_user_id=$1`),
    workout_sets: await q(`select w.* from public.workout_sets w join public.workout_sessions s on s.id = w.session_id where s.owner_user_id=$1`),
    custom_exercises: await q(`select * from public.exercises where owner_user_id=$1`),
    memberships: await q(`select household_id, role, status, joined_at from public.household_memberships where user_id=$1`),
  };
}
