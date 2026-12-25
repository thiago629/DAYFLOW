import { getDb } from "@/server/db";
import { currentUserId } from "@/server/session";
import { exportMyData } from "@/core/domain/profile";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return new Response("No autenticado", { status: 401 });
  const data = await (await getDb()).asUser(userId, (sql) => exportMyData(sql, { userId }));
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="dayflow-mis-datos.json"`,
      "cache-control": "no-store",
    },
  });
}
