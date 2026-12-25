import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cache } from "react";
import { getDb } from "./db";
import { getSessionUserId } from "@/core/auth";
import { toDomainError } from "@/core/errors";
import { dispatchPending } from "@/core/life-sync/engine";
import type { Sql } from "@/core/db/database";
import type { Ctx } from "@/core/domain/common";
import { ZodError } from "zod";

export const SESSION_COOKIE = "df_session";

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Usuario actual (memoizado por petición). */
export const currentUserId = cache(async (): Promise<string | null> => {
  const token = await sessionToken(); // primero la cookie: sin sesión no se abre la BD
  if (!token) return null;
  return getSessionUserId(await getDb(), token);
});

export async function requireUser(): Promise<string> {
  const id = await currentUserId();
  if (!id) redirect("/login");
  return id;
}

/** Lectura como el usuario actual, con RLS. */
export async function read<T>(fn: (sql: Sql, ctx: Ctx) => Promise<T>): Promise<T> {
  const userId = await requireUser();
  const db = await getDb();
  return db.asUser(userId, (sql) => fn(sql, { userId }));
}

export async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}

/**
 * Ejecuta una mutación como el usuario actual y vuelve a `back`.
 * Tras confirmar la transacción, LIFE SYNC procesa los eventos generados (fuera de la transacción del cambio).
 * Los errores se muestran como ?e=CODIGO; nunca se filtran mensajes internos al cliente.
 */
export async function mutate(back: string, fn: (sql: Sql, ctx: Ctx) => Promise<unknown>, opts: { to?: (r: unknown) => string } = {}): Promise<never> {
  const userId = await requireUser();
  const db = await getDb();
  let target = back;
  try {
    const r = await db.asUser(userId, (sql) => fn(sql, { userId }));
    await dispatchPending(db, userId).catch((e) => console.error(JSON.stringify({ level: "error", msg: "life_sync.dispatch_failed", error: String(e) })));
    if (opts.to) target = opts.to(r);
  } catch (e) {
    const code = e instanceof ZodError ? "VALIDATION_FAILED" : toDomainError(e).code;
    if (code === "INTERNAL") console.error(JSON.stringify({ level: "error", msg: "mutation_failed", path: back, error: String(e) }));
    target = withParam(back, "e", code);
  }
  revalidatePath("/", "layout");
  redirect(target);
}

export function withParam(path: string, key: string, value: string) {
  const [p, q = ""] = path.split("?");
  const params = new URLSearchParams(q);
  params.set(key, value);
  return `${p}?${params.toString()}`;
}

/** Convierte FormData en objeto plano; campos repetidos → array. */
export function formObject(fd: FormData): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$")) continue; // campos internos de Next
    if (typeof v !== "string") continue;
    if (k in o) o[k] = ([] as unknown[]).concat(o[k], v);
    else o[k] = v;
  }
  return o;
}

/** URL pública de la app para enlaces en emails. En producción debe fijarse APP_URL (evita inyección de cabecera Host). */
export async function appUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
}
