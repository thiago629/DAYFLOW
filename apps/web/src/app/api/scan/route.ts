import { getDb } from "@/server/db";
import { currentUserId } from "@/server/session";
import { dispatchPending } from "@/core/life-sync/engine";
import { scanImage, validateImage, MAX_IMAGE_BYTES } from "@/core/assistant/scan";
import { scopeSchema } from "@/core/domain/common";
import { getProfile } from "@/core/domain/profile";
import { ERROR_MESSAGES, toDomainError } from "@/core/errors";

/**
 * Escaneo por fetch/XHR (no Server Action) para poder mostrar el progreso de subida y cancelar.
 * La imagen se procesa en memoria y no se guarda.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: ERROR_MESSAGES.UNAUTHENTICATED }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 64 * 1024) return Response.json({ error: "La foto supera 5 MB." }, { status: 413 });
  try {
    const fd = await req.formData();
    const file = fd.get("photo");
    if (!(file instanceof File)) return Response.json({ error: ERROR_MESSAGES.VALIDATION_FAILED }, { status: 400 });
    const image = validateImage(file.type, new Uint8Array(await file.arrayBuffer()));
    const mode = fd.get("mode") === "receipt" ? "receipt" : "pantry";
    const db = await getDb();
    const r = await db.asUser(userId, async (sql) => {
      const p = await getProfile(sql, { userId });
      return scanImage(sql, { userId }, { mode, image, scope: scopeSchema.parse(String(fd.get("scope") ?? "personal")), tz: p.timezone });
    });
    await dispatchPending(db, userId).catch(() => undefined);
    return Response.json({ proposalId: r.proposalId, reply: r.proposalId ? "Listo. Revisa la propuesta y marca lo que quieras guardar." : (r.note || "No se ha identificado nada en la foto.") });
  } catch (e) {
    const d = toDomainError(e);
    return Response.json({ error: ERROR_MESSAGES[d.code] }, { status: d.code === "RATE_LIMITED" ? 429 : d.code === "AI_UNAVAILABLE" ? 503 : 400 });
  }
}
