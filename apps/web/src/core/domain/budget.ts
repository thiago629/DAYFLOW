import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";
import { emit } from "../life-sync/events";
import { addDays, one, optionalText, scopeCols, scopeSchema, todayISO, uuid, type Ctx } from "./common";

export const EXPENSE_CATEGORIES: Record<string, string> = {
  food: "Alimentación", household: "Hogar", transport: "Transporte", health: "Salud", leisure: "Ocio",
  education: "Educación", personal: "Personal", other: "Otros",
};

/** "43,10" / "43.10" / "43" → 4310 céntimos. Enteros para evitar errores de coma flotante. */
export function parseMoneyToMinor(v: string): number {
  const s = v.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new DomainError("VALIDATION_FAILED", "AMOUNT");
  const [e, c = ""] = s.split(".");
  return Number(e) * 100 + Number((c + "00").slice(0, 2));
}

export const formatMoney = (minor: number, currency = "EUR") =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(minor / 100);

const money = z.string().transform((v, ctx) => {
  try { return parseMoneyToMinor(v); } catch { ctx.addIssue({ code: "custom", message: "Importe inválido" }); return z.NEVER; }
});

export async function createBudget(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({
    scope: scopeSchema, name: z.string().trim().min(1).max(60), period: z.enum(["weekly", "monthly"]),
    category: z.enum(Object.keys(EXPENSE_CATEGORIES) as [string, ...string[]]).default("food"), amount: money,
  }).parse(input);
  const [owner, hh] = scopeCols(ctx, d.scope);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.budgets(owner_user_id, household_id, name, period, category, amount_minor, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [owner, hh, d.name, d.period, d.category, d.amount, ctx.userId]));
  await emit(sql, ctx, "BudgetUpdated", { owner_user_id: owner, household_id: hh }, { budgetId: r.id });
}

export async function deleteBudget(sql: Sql, _ctx: Ctx, id: string) {
  const r = await sql.query(`delete from public.budgets where id = $1 returning id`, [uuid.parse(id)]);
  if (!r.rows.length) throw new DomainError("FORBIDDEN");
}

export async function addExpense(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({
    scope: scopeSchema, amount: money,
    category: z.enum(Object.keys(EXPENSE_CATEGORIES) as [string, ...string[]]).default("food"),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), merchant: optionalText(80), note: optionalText(200),
  }).parse(input);
  if (d.amount <= 0) throw new DomainError("VALIDATION_FAILED");
  const [owner, hh] = scopeCols(ctx, d.scope);
  const r = await one(sql.query<{ id: string }>(
    `insert into public.expenses(owner_user_id, household_id, amount_minor, category, occurred_on, merchant, note, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [owner, hh, d.amount, d.category, d.occurredOn, d.merchant, d.note, ctx.userId]));
  await emit(sql, ctx, "ExpenseRecorded", { owner_user_id: owner, household_id: hh }, { amountMinor: d.amount, category: d.category });
  return r.id;
}

export async function deleteExpense(sql: Sql, _ctx: Ctx, id: string) {
  const r = await sql.query(`delete from public.expenses where id = $1 returning id`, [uuid.parse(id)]);
  if (!r.rows.length) throw new DomainError("FORBIDDEN");
}

/** Periodo actual (lunes-domingo o mes natural) en la zona del usuario. */
export function periodRange(period: "weekly" | "monthly", today: string): { from: string; to: string } {
  if (period === "monthly") {
    const from = `${today.slice(0, 7)}-01`;
    const d = new Date(`${from}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    return { from, to: addDays(d.toISOString().slice(0, 10), -1) };
  }
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lunes
  const from = addDays(today, -dow);
  return { from, to: addDays(from, 6) };
}

export interface BudgetSummary {
  id: string; name: string; period: "weekly" | "monthly"; category: string; household_id: string | null;
  amount_minor: number; spent_minor: number; planned_minor: number; from: string; to: string;
}

/** Real = gastos registrados. Previsto = coste estimado de planes confirmados en el periodo (nunca se suma al real). */
export async function budgetSummaries(sql: Sql, ctx: Ctx, tz = "Europe/Madrid", plannedByScope?: Map<string, number>): Promise<BudgetSummary[]> {
  const budgets = (await sql.query<{ id: string; name: string; period: "weekly" | "monthly"; category: string; household_id: string | null; owner_user_id: string | null; amount_minor: number }>(
    `select id, name, period, category, household_id, owner_user_id, amount_minor from public.budgets order by created_at`)).rows;
  const today = todayISO(tz);
  const out: BudgetSummary[] = [];
  for (const b of budgets) {
    const { from, to } = periodRange(b.period, today);
    const s = await one(sql.query<{ spent: number }>(
      `select coalesce(sum(amount_minor),0)::int as spent from public.expenses
       where category = $1 and occurred_on between $2 and $3
         and ((owner_user_id is not distinct from $4::uuid) and (household_id is not distinct from $5::uuid))`,
      [b.category, from, to, b.owner_user_id, b.household_id]));
    const key = b.household_id ?? `u:${b.owner_user_id ?? ctx.userId}`;
    out.push({ ...b, spent_minor: s.spent, planned_minor: b.category === "food" ? plannedByScope?.get(key) ?? 0 : 0, from, to });
  }
  return out;
}

export async function listExpenses(sql: Sql, _ctx: Ctx, limit = 50) {
  return (await sql.query<{ id: string; amount_minor: number; category: string; occurred_on: string; merchant: string | null; note: string | null; household_id: string | null; source: string }>(
    `select id, amount_minor, category, occurred_on::text, merchant, note, household_id, source from public.expenses
     order by occurred_on desc, created_at desc limit $1`, [limit])).rows;
}
