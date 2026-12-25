import "server-only";
import { notFound } from "next/navigation";
import { getDb } from "./db";
import { requireUser } from "./session";
import { isAdmin } from "@/core/distribution";

/** Páginas de administración: a quien no es admin se le responde 404 (no se revela que existen). */
export async function requireAdminPage(): Promise<string> {
  const userId = await requireUser();
  if (!(await isAdmin(await getDb(), userId))) notFound();
  return userId;
}
