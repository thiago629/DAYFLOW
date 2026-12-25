import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { Database } from "./db/database";
import { DomainError } from "./errors";

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 30;
const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MIN = 15;

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(10, "Mínimo 10 caracteres").max(200),
  displayName: z.string().trim().min(1).max(60),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, saltB64, hashB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

// Hash ficticio para igualar tiempos cuando el email no existe (evita enumeración por timing).
let dummyHash: Promise<string> | undefined;

export async function register(db: Database, input: unknown): Promise<string> {
  const data = registerSchema.parse(input);
  const passwordHash = await hashPassword(data.password);
  return db.asSystem(async (sql) => {
    const exists = await sql.query("select 1 from auth.users where email = $1", [data.email]);
    if (exists.rows.length) throw new DomainError("CONFLICT", "EMAIL_TAKEN");
    const u = await sql.query<{ id: string }>(
      "insert into auth.users(email, password_hash) values ($1, $2) returning id", [data.email, passwordHash]);
    const id = u.rows[0]!.id;
    await sql.query("insert into public.profiles(id, display_name) values ($1, $2)", [id, data.displayName]);
    await sql.query("insert into public.audit_logs(actor_user_id, action) values ($1, 'auth.registered')", [id]);
    return id;
  });
}

export async function login(db: Database, input: unknown, clientKey: string): Promise<{ token: string; userId: string }> {
  const data = loginSchema.parse(input);
  const rlKey = sha256(`${clientKey}|${data.email}`);
  const user = await db.asSystem(async (sql) => {
    const n = await sql.query<{ n: number }>(
      `select count(*)::int as n from auth.login_attempts where key = $1 and at > now() - ($2 || ' minutes')::interval`,
      [rlKey, String(ATTEMPT_WINDOW_MIN)]);
    if ((n.rows[0]?.n ?? 0) >= MAX_ATTEMPTS) throw new DomainError("RATE_LIMITED");
    const r = await sql.query<{ id: string; password_hash: string }>(
      "select id, password_hash from auth.users where email = $1", [data.email]);
    return r.rows[0];
  });
  dummyHash ??= hashPassword("dummy-password-for-timing");
  const ok = user ? await verifyPassword(data.password, user.password_hash) : (await verifyPassword(data.password, await dummyHash), false);
  if (!user || !ok) {
    await db.asSystem((sql) => sql.query("insert into auth.login_attempts(key) values ($1)", [rlKey]));
    throw new DomainError("UNAUTHENTICATED", "INVALID_CREDENTIALS");
  }
  const token = newToken();
  await db.asSystem(async (sql) => {
    await sql.query("delete from auth.login_attempts where key = $1", [rlKey]);
    await sql.query(
      `insert into auth.sessions(token_hash, user_id, expires_at) values ($1, $2, now() + ($3 || ' days')::interval)`,
      [sha256(token), user.id, String(SESSION_DAYS)]);
    await sql.query("insert into public.audit_logs(actor_user_id, action) values ($1, 'auth.login')", [user.id]);
  });
  return { token, userId: user.id };
}

export async function getSessionUserId(db: Database, token: string | undefined): Promise<string | null> {
  if (!token || token.length > 100) return null;
  const r = await db.asSystem((sql) => sql.query<{ user_id: string }>(
    `update auth.sessions set last_seen_at = now()
     where token_hash = $1 and expires_at > now() returning user_id`, [sha256(token)]));
  return r.rows[0]?.user_id ?? null;
}

export async function logout(db: Database, token: string | undefined, allDevices = false): Promise<void> {
  if (!token) return;
  await db.asSystem(async (sql) => {
    if (allDevices) {
      await sql.query(
        "delete from auth.sessions where user_id = (select user_id from auth.sessions where token_hash = $1)", [sha256(token)]);
    } else {
      await sql.query("delete from auth.sessions where token_hash = $1", [sha256(token)]);
    }
  });
}

/** Borrado de cuenta: elimina usuario y, en cascada, sus datos personales. Los hogares que posee deben transferirse antes. */
export async function deleteAccount(db: Database, userId: string): Promise<void> {
  await db.asSystem(async (sql) => {
    const owned = await sql.query(
      `select 1 from public.household_memberships m
       where m.user_id = $1 and m.role = 'owner' and m.status = 'active'
         and exists (select 1 from public.household_memberships o
                     where o.household_id = m.household_id and o.user_id <> $1 and o.status = 'active')`, [userId]);
    if (owned.rows.length) throw new DomainError("BUSINESS_RULE", "TRANSFER_OWNERSHIP_FIRST");
    // Hogares donde es el único miembro: se eliminan con todo su contenido.
    await sql.query(
      `delete from public.households h where exists (select 1 from public.household_memberships m
         where m.household_id = h.id and m.user_id = $1 and m.role = 'owner')
         and not exists (select 1 from public.household_memberships o
         where o.household_id = h.id and o.user_id <> $1 and o.status = 'active')`, [userId]);
    // Recursos personales se borran en cascada (owner_user_id). En recursos del hogar, la autoría pasa a NULL (FK on delete set null).
    await sql.query("delete from auth.users where id = $1", [userId]);
  });
}

// ───────── Verificación de email y recuperación de contraseña ─────────
const RESET_TTL_MIN = 60;
const VERIFY_TTL_HOURS = 48;
const MAX_EMAIL_REQUESTS_PER_HOUR = 3;

async function issueEmailToken(db: Database, userId: string, kind: "verify" | "reset", ttl: string): Promise<string> {
  const token = newToken();
  await db.asSystem(async (sql) => {
    // Un token nuevo invalida los anteriores del mismo tipo.
    await sql.query(`update auth.email_tokens set used_at = now() where user_id = $1 and kind = $2 and used_at is null`, [userId, kind]);
    await sql.query(`insert into auth.email_tokens(user_id, kind, token_hash, expires_at) values ($1,$2,$3, now() + $4::interval)`,
      [userId, kind, sha256(token), ttl]);
  });
  return token;
}

async function emailRateLimited(db: Database, key: string): Promise<boolean> {
  return db.asSystem(async (sql) => {
    const n = await sql.query<{ n: number }>(
      `select count(*)::int as n from auth.login_attempts where key = $1 and at > now() - interval '1 hour'`, [key]);
    if ((n.rows[0]?.n ?? 0) >= MAX_EMAIL_REQUESTS_PER_HOUR) return true;
    await sql.query(`insert into auth.login_attempts(key) values ($1)`, [key]);
    return false;
  });
}

/** Envía el enlace de verificación al email del usuario. */
export async function sendVerificationEmail(db: Database, userId: string, appUrl: string, send: (to: string, subject: string, text: string) => Promise<void>) {
  const u = (await db.asSystem((sql) => sql.query<{ email: string; email_verified_at: string | null }>(
    `select email, email_verified_at from auth.users where id = $1`, [userId]))).rows[0];
  if (!u || u.email_verified_at) return;
  if (await emailRateLimited(db, sha256(`verify|${userId}`))) throw new DomainError("RATE_LIMITED");
  const token = await issueEmailToken(db, userId, "verify", `${VERIFY_TTL_HOURS} hours`);
  await send(u.email, "Confirma tu email en DAYFLOW",
    `Hola:\n\nConfirma tu email abriendo este enlace (caduca en ${VERIFY_TTL_HOURS} horas):\n${appUrl}/verify/${token}\n\nSi no has creado una cuenta en DAYFLOW, ignora este mensaje.`);
}

export async function verifyEmail(db: Database, token: string): Promise<string> {
  const t = z.string().min(20).max(100).parse(token);
  return db.asSystem(async (sql) => {
    const r = await sql.query<{ user_id: string }>(
      `update auth.email_tokens set used_at = now() where token_hash = $1 and kind = 'verify' and used_at is null and expires_at > now() returning user_id`, [sha256(t)]);
    const userId = r.rows[0]?.user_id;
    if (!userId) throw new DomainError("INVITATION_INVALID", "TOKEN_INVALID");
    await sql.query(`update auth.users set email_verified_at = coalesce(email_verified_at, now()) where id = $1`, [userId]);
    await sql.query(`insert into public.audit_logs(actor_user_id, action) values ($1, 'auth.email_verified')`, [userId]);
    return userId;
  });
}

export async function isEmailVerified(db: Database, userId: string): Promise<boolean> {
  const r = await db.asSystem((sql) => sql.query<{ v: boolean }>(`select email_verified_at is not null as v from auth.users where id = $1`, [userId]));
  return r.rows[0]?.v ?? false;
}

/**
 * Solicitud de recuperación. Siempre responde igual exista o no el email (no revela cuentas).
 * Límite: 3 solicitudes/hora por email.
 */
export async function requestPasswordReset(db: Database, email: string, appUrl: string, send: (to: string, subject: string, text: string) => Promise<void>): Promise<void> {
  const e = loginSchema.shape.email.parse(email);
  if (await emailRateLimited(db, sha256(`reset|${e}`))) return;
  const u = (await db.asSystem((sql) => sql.query<{ id: string }>(`select id from auth.users where email = $1`, [e]))).rows[0];
  if (!u) return;
  const token = await issueEmailToken(db, u.id, "reset", `${RESET_TTL_MIN} minutes`);
  await send(e, "Restablece tu contraseña de DAYFLOW",
    `Hola:\n\nPara elegir una contraseña nueva abre este enlace (caduca en ${RESET_TTL_MIN} minutos y solo sirve una vez):\n${appUrl}/reset/${token}\n\nSi no lo has pedido tú, ignora este mensaje: tu contraseña no cambia.`);
}

/** Cambia la contraseña con un token válido y cierra todas las sesiones abiertas. */
export async function resetPassword(db: Database, token: string, newPassword: string): Promise<void> {
  const t = z.string().min(20).max(100).parse(token);
  const pw = registerSchema.shape.password.parse(newPassword);
  const hash = await hashPassword(pw);
  await db.asSystem(async (sql) => {
    const r = await sql.query<{ user_id: string }>(
      `update auth.email_tokens set used_at = now() where token_hash = $1 and kind = 'reset' and used_at is null and expires_at > now() returning user_id`, [sha256(t)]);
    const userId = r.rows[0]?.user_id;
    if (!userId) throw new DomainError("INVITATION_INVALID", "TOKEN_INVALID");
    await sql.query(`update auth.users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) where id = $1`, [userId, hash]);
    await sql.query(`delete from auth.sessions where user_id = $1`, [userId]);
    await sql.query(`insert into public.audit_logs(actor_user_id, action) values ($1, 'auth.password_reset')`, [userId]);
  });
}

/** Comprueba si un token de restablecimiento sigue vigente (para mostrar el formulario o un error). */
export async function resetTokenValid(db: Database, token: string): Promise<boolean> {
  if (!token || token.length > 100) return false;
  const r = await db.asSystem((sql) => sql.query(
    `select 1 from auth.email_tokens where token_hash = $1 and kind = 'reset' and used_at is null and expires_at > now()`, [sha256(token)]));
  return r.rows.length > 0;
}
