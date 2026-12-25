import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { createDatabase, type Database } from "@/core/db/database";

/**
 * Base de datos para tests: PGlite en memoria por defecto.
 * Con TEST_DATABASE_URL (Postgres real, p. ej. un contenedor local desechable) cada fichero de tests
 * crea su propia base de datos nueva, para probar el adaptador de producción.
 */
export async function testDatabase(): Promise<Database> {
  const admin = process.env.TEST_DATABASE_URL;
  if (!admin) return createDatabase();
  const name = `dayflow_test_${randomBytes(6).toString("hex")}`;
  const a = postgres(admin, { max: 1, onnotice: () => undefined });
  await a.unsafe(`create database ${name}`);
  await a.end();
  const u = new URL(admin);
  u.pathname = `/${name}`;
  return createDatabase({ url: u.toString() });
}
