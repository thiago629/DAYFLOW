import "server-only";
import { createDatabase, type Database } from "@/core/db/database";

/**
 * Singleton de base de datos para el proceso de Next.js.
 * Se guarda en globalThis para sobrevivir al hot reload en desarrollo.
 */
const g = globalThis as unknown as { __dayflowDb?: Promise<Database> };

export function getDb(): Promise<Database> {
  if (!g.__dayflowDb) {
    g.__dayflowDb = process.env.DATABASE_URL
      ? createDatabase({ url: process.env.DATABASE_URL })
      : createDatabase({ dataDir: process.env.DAYFLOW_DB_DIR || "./.data/pg" });
  }
  return g.__dayflowDb;
}
