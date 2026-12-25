import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/server/db";
import { pushEnabled, runPushCycle } from "@/core/push";

/** Lo llama el cron del hosting cada 5–10 min: `Authorization: Bearer $CRON_SECRET`. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ok = Boolean(secret) && got.length === secret!.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret!));
  if (!ok) return new Response("No autorizado", { status: 401 });
  if (!pushEnabled()) return Response.json({ error: "PUSH_DISABLED" }, { status: 503 });
  return Response.json(await runPushCycle(await getDb()));
}
