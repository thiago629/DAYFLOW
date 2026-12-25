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
