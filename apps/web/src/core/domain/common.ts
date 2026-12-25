import { z } from "zod";
import type { Sql } from "../db/database";
import { DomainError } from "../errors";

export interface Ctx {
  userId: string;
}

/** Ámbito de un recurso: "personal" o el id de un hogar. */
export const scopeSchema = z.union([z.literal("personal"), z.string().uuid()]);
export type Scope = z.infer<typeof scopeSchema>;

export function scopeCols(ctx: Ctx, scope: Scope): [string | null, string | null] {
  return scope === "personal" ? [ctx.userId, null] : [null, scope];
}

export const uuid = z.string().uuid();
export const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null));
export const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Fecha inválida");

export async function one<T>(p: Promise<{ rows: T[] }>): Promise<T> {
  const r = await p;
  const row = r.rows[0];
  if (!row) throw new DomainError("NOT_FOUND");
  return row;
}

export async function audit(sql: Sql, ctx: Ctx, action: string, target?: { type: string; id: string }, householdId?: string | null, metadata: object = {}) {
  await sql.query(
    `insert into public.audit_logs(actor_user_id, action, target_type, target_id, household_id, metadata) values ($1,$2,$3,$4,$5,$6)`,
    [ctx.userId, action, target?.type ?? null, target?.id ?? null, householdId ?? null, JSON.stringify(metadata)],
  );
}

/** Comprueba que un usuario es miembro activo del hogar (para asignaciones). */
export async function assertMember(sql: Sql, householdId: string, userId: string) {
  const r = await sql.query(
    `select 1 from public.household_memberships where household_id = $1 and user_id = $2 and status = 'active'`,
    [householdId, userId]);
  if (!r.rows.length) throw new DomainError("VALIDATION_FAILED", "ASSIGNEE_NOT_MEMBER");
}

export const todayISO = (tz = "Europe/Madrid", d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
