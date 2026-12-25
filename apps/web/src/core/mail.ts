import type { Database } from "./db/database";
import { DomainError } from "./errors";

/**
 * Envío de email.
 *  - Producción: proveedor Resend (RESEND_API_KEY + MAIL_FROM). La clave solo vive en el servidor.
 *  - Desarrollo (sin proveedor y NODE_ENV != production, o DAYFLOW_DEV_MAIL=1): el mensaje se guarda en
 *    el buzón de desarrollo (auth.dev_mailbox) y se puede leer en /dev/mail. Nunca se envía a nadie.
 *  - Sin proveedor en producción → EMAIL_UNAVAILABLE (no se finge el envío).
 */
export interface Mail { to: string; subject: string; text: string }

export const mailProviderConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
/**
 * El buzón de desarrollo muestra enlaces de recuperación: jamás debe estar activo en un despliegue público.
 * Se desactiva si hay proveedor, o si APP_URL apunta a un host que no es local.
 */
export const devMailEnabled = () => {
  if (mailProviderConfigured()) return false;
  const app = process.env.APP_URL;
  if (app && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(app)) return false;
  return process.env.DAYFLOW_DEV_MAIL === "1" || process.env.NODE_ENV !== "production";
};

export async function sendMail(db: Database, mail: Mail): Promise<void> {
  if (mailProviderConfigured()) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) {
      console.error(JSON.stringify({ level: "error", msg: "mail.provider_error", status: res.status }));
      throw new DomainError("EMAIL_UNAVAILABLE", `PROVIDER_${res.status}`);
    }
    return;
  }
  if (devMailEnabled()) {
    await db.asSystem((sql) => sql.query(`insert into auth.dev_mailbox(to_email, subject, body) values ($1,$2,$3)`, [mail.to, mail.subject, mail.text]));
    return;
  }
  throw new DomainError("EMAIL_UNAVAILABLE", "NOT_CONFIGURED");
}

export async function readDevMailbox(db: Database, limit = 20) {
  if (!devMailEnabled()) return [];
  return (await db.asSystem((sql) => sql.query<{ id: number; to_email: string; subject: string; body: string; created_at: string }>(
    `select id, to_email, subject, body, created_at::text from auth.dev_mailbox order by id desc limit $1`, [limit]))).rows;
}
