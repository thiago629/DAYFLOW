import "server-only";
import type { Sql } from "@/core/db/database";
import type { Ctx } from "@/core/domain/common";
import { listMyHouseholds } from "@/core/domain/households";
import { getProfile } from "@/core/domain/profile";

/** Contexto común de pantalla: perfil y hogares del usuario. */
export async function base(sql: Sql, ctx: Ctx) {
  const [profile, households] = await Promise.all([getProfile(sql, ctx), listMyHouseholds(sql, ctx)]);
  return { profile, households, tz: profile.timezone };
}
