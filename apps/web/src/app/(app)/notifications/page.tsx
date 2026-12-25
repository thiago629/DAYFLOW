import Link from "next/link";
import { read } from "@/server/session";
import { markNotificationsReadAction } from "@/server/actions";
import { generateReminders, listNotifications } from "@/core/domain/notifications";
import { getProfile } from "@/core/domain/profile";
import { vapidConfig } from "@/core/push";
import { EnableBrowserNotifications } from "@/components/EnableBrowserNotifications";
import { Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Avisos" };

export default async function NotificationsPage() {
  const items = await read(async (sql, ctx) => {
    const p = await getProfile(sql, ctx);
    await generateReminders(sql, ctx, p.timezone);
    return listNotifications(sql);
  });
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHeader icon="bell" tone="sun" title="Avisos" subtitle="Vencimientos, eventos próximos, caducidades, entrenos y sugerencias" />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <EnableBrowserNotifications vapidPublicKey={vapidConfig()?.publicKey ?? null} />
        {unread > 0 && <form action={markNotificationsReadAction}><button className="btn-ghost">Marcar todo como leído</button></form>}
      </div>
      {items.length === 0 ? <Empty icon="bell" tone="sun">No tienes avisos.</Empty> : (
        <ul className="card divide-y divide-line">
          {items.map((n) => (
            <li key={n.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-brand"}`} />
              {n.link ? <Link className="flex-1 hover:underline" href={n.link}>{n.title}</Link> : <span className="flex-1">{n.title}</span>}
              {!n.read_at && <form action={markNotificationsReadAction}><input type="hidden" name="id" value={n.id} /><button className="text-xs text-muted underline">Leído</button></form>}
            </li>
          ))}
        </ul>
      )}
      <p className="muted mt-4">Con la app cerrada, los avisos llegan si el servidor tiene claves VAPID y un cron que llame a /api/cron/push (ver docs/pwa/PUSH_NOTIFICATIONS.md).</p>
    </>
  );
}
