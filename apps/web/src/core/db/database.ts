import { PGlite, type Transaction } from "@electric-sql/pglite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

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

async function migrate(db: PGlite) {
  await db.exec(`create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`);
  const root = migrationsRoot();
  const files = [
    ...readdirSync(path.join(root, "local")).filter((f) => f.endsWith(".sql")).map((f) => path.join("local", f)),
    ...readdirSync(path.join(root, "migrations")).filter((f) => f.endsWith(".sql")).map((f) => path.join("migrations", f)),
  ];
  const applied = new Set((await db.query<{ name: string }>(`select name from public._migrations`)).rows.map((r) => r.name));
  for (const rel of files) {
    const name = rel.replaceAll("\\", "/");
    if (applied.has(name)) continue;
    const sqlText = readFileSync(path.join(root, rel), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sqlText);
      await tx.query(`insert into public._migrations(name) values ($1)`, [name]);
    });
  }
  // _migrations no debe ser accesible por usuarios
  await db.exec(`alter table public._migrations enable row level security; alter table public._migrations force row level security;
                 revoke all on public._migrations from authenticated;`);
}

export async function createDatabase(opts: { dataDir?: string } = {}): Promise<Database> {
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
