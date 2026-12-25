import { NextResponse } from "next/server";
import { currentUserId } from "@/server/session";
import { getDb } from "@/server/db";
import { getProfile } from "@/core/domain/profile";
import { generateReminders, latestChange, unreadNotifications } from "@/core/domain/notifications";

export const dynamic = "force-dynamic";

/**
 * Sondeo ligero para tiempo real entre dispositivos: devuelve la última marca de cambio visible
 * (RLS) y los avisos sin leer. El cliente refresca la vista si la marca cambia.
 */
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const db = await getDb();
  const data = await db.asUser(userId, async (sql) => {
    const p = await getProfile(sql, { userId });
    await generateReminders(sql, { userId }, p.timezone);
    const [mark, unread] = await Promise.all([latestChange(sql), unreadNotifications(sql)]);
    return { mark, unread: unread.count, latest: unread.latest.map((n) => ({ id: n.id, title: n.title, link: n.link })) };
  });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
