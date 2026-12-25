import { sendNotification } from "web-push";
import { z } from "zod";
import type { Database, Sql } from "./db/database";
import type { Ctx } from "./domain/common";
import { generateReminders } from "./domain/notifications";

/**
 * Web Push estándar (VAPID). Las claves se generan en local con `npx web-push generate-vapid-keys`
 * y se guardan en el servidor (VAPID_PRIVATE_KEY nunca llega al cliente). Sin claves → desactivado.
 * El envío pasa por el servicio push del navegador (Google/Apple/Mozilla), que no ve el contenido cifrado.
 */
export function vapidConfig(env: Record<string, string | undefined> = process.env) {
  const publicKey = env.VAPID_PUBLIC_KEY, privateKey = env.VAPID_PRIVATE_KEY, subject = env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}
export const pushEnabled = () => vapidConfig() !== null;

export const subscriptionSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

export async function saveSubscription(sql: Sql, ctx: Ctx, input: unknown) {
  const s = subscriptionSchema.parse(input);
  // Si el endpoint era de otra cuenta en este navegador, se elimina (el servidor, no el cliente, decide).
  await sql.query(`delete from public.push_subscriptions where endpoint = $1`, [s.endpoint]);
  await sql.query(`insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values ($1,$2,$3,$4)`,
    [ctx.userId, s.endpoint, s.keys.p256dh, s.keys.auth]);
}
export async function removeSubscription(sql: Sql, endpoint: string) {
  await sql.query(`delete from public.push_subscriptions where endpoint = $1`, [endpoint]);
}

export type Sender = (sub: { endpoint: string; p256dh: string; auth: string }, payload: string) => Promise<void>;

const defaultSender: Sender = async (sub, payload) => {
  const v = vapidConfig();
  if (!v) throw new Error("push disabled");
  await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload,
    { vapidDetails: { subject: v.subject, publicKey: v.publicKey, privateKey: v.privateKey }, TTL: 3600 });
};

/**
 * Genera recordatorios para quienes tienen push activado y envía los avisos nuevos (de la última hora)
 * que aún no se enviaron. Pensado para ejecutarse cada pocos minutos desde un cron del hosting.
 * Si la suscripción caducó (404/410), se borra.
 */
export async function runPushCycle(db: Database, send: Sender = defaultSender): Promise<{ sent: number; removed: number }> {
  const users = await db.asSystem((sql) => sql.query<{ user_id: string; timezone: string }>(
    `select distinct s.user_id, coalesce(p.timezone, 'Europe/Madrid') as timezone
       from public.push_subscriptions s left join public.profiles p on p.id = s.user_id`));
  let sent = 0, removed = 0;
  for (const u of users.rows) {
    await db.asUser(u.user_id, (sql) => generateReminders(sql, { userId: u.user_id }, u.timezone));
    const pending = await db.asSystem((sql) => sql.query<{ id: string; title: string; link: string; kind: string }>(
      `select id, title, link, kind from public.notifications
        where user_id = $1 and pushed_at is null and read_at is null and created_at > now() - interval '1 hour'
        order by created_at limit 5`, [u.user_id]));
    if (!pending.rows.length) continue;
    const subs = await db.asSystem((sql) => sql.query<{ endpoint: string; p256dh: string; auth: string }>(
      `select endpoint, p256dh, auth from public.push_subscriptions where user_id = $1`, [u.user_id]));
    for (const n of pending.rows) {
      const payload = JSON.stringify({ title: "DAYFLOW", body: n.title, link: n.link, tag: n.kind });
      for (const s of subs.rows) {
        try {
          await send(s, payload);
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) {
            await db.asSystem((sql) => sql.query(`delete from public.push_subscriptions where endpoint = $1`, [s.endpoint]));
            removed++;
          }
        }
      }
      await db.asSystem((sql) => sql.query(`update public.notifications set pushed_at = now() where id = $1`, [n.id]));
    }
  }
  return { sent, removed };
}
