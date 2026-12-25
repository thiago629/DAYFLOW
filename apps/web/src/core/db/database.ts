import { PGlite, type Transaction } from "@electric-sql/pglite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

/** Ejecutor mínimo de SQL común a la conexión y a una transacción. */
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Database {
  /** Ejecuta fn como el usuario indicado: rol `authenticated` + auth.uid() fijado ⇒ RLS activo. */
  asUser<T>(userId: string, fn: (sql: Sql) => Promise<T>): Promise<T>;
  /** Ejecuta fn con privilegios de sistema (solo auth interna, migraciones, mantenimiento). */
  asSystem<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function migrationsRoot(): string {
  // Funciona tanto desde Next (cwd = apps/web) como desde Vitest.
  return path.resolve(process.cwd(), "db");
}

function migrationFiles(): { name: string; sql: string }[] {
  const root = migrationsRoot();
  const files = [
    ...readdirSync(path.join(root, "local")).filter((f) => f.endsWith(".sql")).sort().map((f) => path.join("local", f)),
    ...readdirSync(path.join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort().map((f) => path.join("migrations", f)),
  ];
  return files.map((rel) => ({ name: rel.replaceAll("\\", "/"), sql: readFileSync(path.join(root, rel), "utf8") }));
}

const MIGRATIONS_TABLE = `create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`;
const LOCK_MIGRATIONS = `alter table public._migrations enable row level security; alter table public._migrations force row level security;
                 revoke all on public._migrations from authenticated;`;

async function migrate(db: PGlite) {
  await db.exec(MIGRATIONS_TABLE);
  const applied = new Set((await db.query<{ name: string }>(`select name from public._migrations`)).rows.map((r) => r.name));
  for (const m of migrationFiles()) {
    if (applied.has(m.name)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.query(`insert into public._migrations(name) values ($1)`, [m.name]);
    });
  }
  // _migrations no debe ser accesible por usuarios
  await db.exec(LOCK_MIGRATIONS);
}

/**
 * Crea la base de datos:
 *  - Con `url` (DATABASE_URL): Postgres real (gestionado o propio) mediante postgres.js.
 *  - Sin `url`: PGlite embebido (desarrollo y tests), en `dataDir` o en memoria.
 */
export async function createDatabase(opts: { dataDir?: string; url?: string } = {}): Promise<Database> {
  if (opts.url) return createPostgresDatabase(opts.url);
  if (opts.dataDir) mkdirSync(opts.dataDir, { recursive: true });
  const pg = opts.dataDir ? new PGlite(opts.dataDir) : new PGlite();
  await pg.waitReady;
  await migrate(pg);

  const wrap = (tx: Transaction): Sql => ({
    query: async <T,>(text: string, params?: unknown[]) => {
      const r = await tx.query<T>(text, params ?? []);
      return { rows: r.rows };
    },
  });

  return {
    async asUser(userId, fn) {
      if (!UUID_RE.test(userId)) throw new Error("asUser: userId inválido");
      return pg.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        await tx.exec(`set local role authenticated`);
        return fn(wrap(tx));
      });
    },
    async asSystem(fn) {
      return pg.transaction(async (tx) => fn(wrap(tx)));
    },
    async close() {
      await pg.close();
    },
  };
}

// ───────────── Postgres real (DATABASE_URL) ─────────────
/**
 * Requisitos del usuario de conexión (se comprueban al arrancar):
 *  - BYPASSRLS o superusuario: las operaciones de sistema (auth interna, migraciones) no pasan por RLS.
 *    Las peticiones de usuarios SIEMPRE se ejecutan con `set local role authenticated`, donde RLS sí aplica.
 *  - Poder crear/usar el rol `authenticated` (CREATEROLE la primera vez, o que ya exista y sea miembro).
 */
async function createPostgresDatabase(url: string): Promise<Database> {
  const pg = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10), onnotice: () => undefined, idle_timeout: 30,
    // Igual que PGlite: un string para json/jsonb ya es JSON serializado (el dominio usa JSON.stringify).
    types: { json: { to: 3802, from: [114, 3802], serialize: (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x)), parse: (x: string) => JSON.parse(x) } },
  });
  const me = (await pg<{ ok: boolean }[]>`select (rolsuper or rolbypassrls) as ok from pg_roles where rolname = current_user`)[0];
  if (!me?.ok) {
    await pg.end();
    throw new Error("DATABASE_URL: el usuario de conexión necesita BYPASSRLS (o ser superusuario) para las operaciones de sistema.");
  }
  await pg.unsafe(MIGRATIONS_TABLE);
  // Un solo proceso migra a la vez (bloqueo consultivo).
  await pg.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(727274)`;
    const applied = new Set((await tx<{ name: string }[]>`select name from public._migrations`).map((r) => r.name));
    for (const m of migrationFiles()) {
      if (applied.has(m.name)) continue;
      await tx.unsafe(m.sql);
      if (m.name.startsWith("local/000")) {
        // Permite al usuario de conexión adoptar el rol authenticated.
        await tx.unsafe(`do $$ begin execute format('grant authenticated to %I', current_user); exception when others then null; end $$;`);
      }
      await tx`insert into public._migrations(name) values (${m.name})`;
    }
  });
  await pg.unsafe(LOCK_MIGRATIONS);

  const wrap = (tx: postgres.TransactionSql): Sql => ({
    query: async <T,>(text: string, params?: unknown[]) => {
      const rows = await tx.unsafe(text, (params ?? []).map(toPgParam) as postgres.ParameterOrJSON<never>[]);
      return { rows: [...rows] as T[] };
    },
  });

  return {
    async asUser(userId, fn) {
      if (!UUID_RE.test(userId)) throw new Error("asUser: userId inválido");
      return pg.begin(async (tx) => {
        await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
        await tx.unsafe(`set local role authenticated`);
        return fn(wrap(tx));
      }) as Promise<Awaited<ReturnType<typeof fn>>>;
    },
    async asSystem(fn) {
      return pg.begin(async (tx) => fn(wrap(tx))) as Promise<Awaited<ReturnType<typeof fn>>>;
    },
    async close() {
      await pg.end({ timeout: 5 });
    },
  };
}

/** undefined → null (mismo comportamiento que PGlite). */
function toPgParam(v: unknown): unknown {
  return v === undefined ? null : v;
}
