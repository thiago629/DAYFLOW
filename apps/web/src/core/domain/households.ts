import { z } from "zod";
import type { Sql } from "../db/database";
import { newToken, sha256 } from "../auth";
import { DomainError } from "../errors";
import { audit, one, uuid, type Ctx } from "./common";

export interface HouseholdSummary { id: string; name: string; role: "owner" | "admin" | "member" }

export async function listMyHouseholds(sql: Sql, ctx: Ctx): Promise<HouseholdSummary[]> {
  const r = await sql.query<HouseholdSummary>(
    `select h.id, h.name, m.role from public.households h
     join public.household_memberships m on m.household_id = h.id
     where m.user_id = $1 and m.status = 'active' order by m.joined_at`, [ctx.userId]);
  return r.rows;
}

export async function createHousehold(sql: Sql, _ctx: Ctx, input: unknown): Promise<string> {
  const { name } = z.object({ name: z.string().trim().min(1).max(60) }).parse(input);
  const r = await one(sql.query<{ id: string }>(`select public.create_household($1) as id`, [name]));
  return r.id;
}

export async function getHousehold(sql: Sql, ctx: Ctx, householdId: string) {
  const h = await one(sql.query<{ id: string; name: string }>(`select id, name from public.households where id = $1`, [uuid.parse(householdId)]));
  const members = await sql.query<{ user_id: string; display_name: string; role: string; joined_at: string }>(
    `select m.user_id, p.display_name, m.role, m.joined_at from public.household_memberships m
     join public.profiles p on p.id = m.user_id
     where m.household_id = $1 and m.status = 'active' order by m.joined_at`, [householdId]);
  const myRole = members.rows.find((m) => m.user_id === ctx.userId)?.role ?? null;
  const dependents = await sql.query<{ id: string; alias: string; age_band: string }>(
    `select id, alias, age_band from public.dependent_profiles where household_id = $1 order by created_at`, [householdId]);
  const invitations = myRole === "owner" || myRole === "admin"
    ? (await sql.query<{ id: string; role: string; expires_at: string }>(
        `select id, role, expires_at from public.household_invitations
         where household_id = $1 and used_at is null and revoked_at is null and expires_at > now() order by created_at desc`, [householdId])).rows
    : [];
  return { ...h, members: members.rows, myRole, dependents: dependents.rows, invitations };
}

const INVITE_TTL_HOURS = 24 * 7;

/** Crea una invitación de un solo uso. Devuelve el token en claro UNA vez; en la BD solo se guarda su hash. */
export async function createInvitation(sql: Sql, ctx: Ctx, input: unknown): Promise<{ token: string; expiresAt: string }> {
  const { householdId, role } = z.object({ householdId: uuid, role: z.enum(["admin", "member"]).default("member") }).parse(input);
  const token = newToken();
  const r = await sql.query<{ expires_at: string }>(
    `insert into public.household_invitations(household_id, token_hash, role, expires_at, created_by)
     values ($1, $2, $3, now() + ($4 || ' hours')::interval, $5) returning expires_at`,
    [householdId, sha256(token), role, String(INVITE_TTL_HOURS), ctx.userId]);
  if (!r.rows[0]) throw new DomainError("FORBIDDEN");
  await audit(sql, ctx, "household.invitation_created", undefined, householdId, { role });
  return { token, expiresAt: r.rows[0].expires_at };
}

export async function revokeInvitation(sql: Sql, _ctx: Ctx, invitationId: string) {
  const r = await sql.query(`update public.household_invitations set revoked_at = now() where id = $1 and used_at is null returning id`, [uuid.parse(invitationId)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

export async function acceptInvitation(sql: Sql, _ctx: Ctx, token: string): Promise<string> {
  const t = z.string().min(20).max(100).parse(token);
  const r = await one(sql.query<{ id: string }>(`select public.accept_invitation($1) as id`, [sha256(t)]));
  return r.id;
}

export async function removeMember(sql: Sql, _ctx: Ctx, householdId: string, userId: string) {
  await sql.query(`select public.remove_member($1, $2)`, [uuid.parse(householdId), uuid.parse(userId)]);
}

export async function changeRole(sql: Sql, _ctx: Ctx, householdId: string, userId: string, role: string) {
  await sql.query(`select public.change_member_role($1, $2, $3)`, [uuid.parse(householdId), uuid.parse(userId), z.enum(["admin", "member"]).parse(role)]);
}

export async function addDependent(sql: Sql, ctx: Ctx, input: unknown) {
  const d = z.object({
    householdId: uuid,
    alias: z.string().trim().min(1).max(40),
    ageBand: z.enum(["0-2", "3-5", "6-9", "10-12", "13-15", "16-17"]),
  }).parse(input);
  await sql.query(`insert into public.dependent_profiles(household_id, alias, age_band, created_by) values ($1,$2,$3,$4)`,
    [d.householdId, d.alias, d.ageBand, ctx.userId]);
}

export async function removeDependent(sql: Sql, _ctx: Ctx, id: string) {
  const r = await sql.query(`delete from public.dependent_profiles where id = $1 returning id`, [uuid.parse(id)]);
  if (!r.rows.length) throw new DomainError("NOT_FOUND");
}

/** El owner cede la propiedad a otro miembro activo; él pasa a admin. Requerido antes de salir o borrar la cuenta. */
export async function transferOwnership(sql: Sql, _ctx: Ctx, householdId: string, newOwnerId: string) {
  await sql.query(`select public.transfer_household_ownership($1, $2)`, [uuid.parse(householdId), uuid.parse(newOwnerId)]);
}
