import { getDb } from "@/server/db";
import { currentUserId } from "@/server/session";
import { pushEnabled, removeSubscription, saveSubscription } from "@/core/push";

async function guard(req: Request) {
  // Solo peticiones del propio origen (además de la cookie SameSite).
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return null;
  return currentUserId();
}

export async function POST(req: Request) {
  const userId = await guard(req);
  if (!userId) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!pushEnabled()) return Response.json({ error: "PUSH_DISABLED" }, { status: 503 });
  try {
    const body = await req.json();
    await (await getDb()).asUser(userId, (sql) => saveSubscription(sql, { userId }, body));
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "VALIDATION_FAILED" }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const userId = await guard(req);
  if (!userId) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { endpoint } = await req.json().catch(() => ({ endpoint: "" }));
  await (await getDb()).asUser(userId, (sql) => removeSubscription(sql, String(endpoint)));
  return Response.json({ ok: true });
}
