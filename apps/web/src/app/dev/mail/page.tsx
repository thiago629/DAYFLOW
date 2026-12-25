import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { devMailEnabled, readDevMailbox } from "@/core/mail";

export const metadata = { title: "Buzón de desarrollo" };
export const dynamic = "force-dynamic";

/** Solo existe en modo desarrollo de correo (sin proveedor). En producción con proveedor devuelve 404. */
export default async function DevMailPage() {
  if (!devMailEnabled()) notFound();
  const mails = await readDevMailbox(await getDb());
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="h1 mb-1">Buzón de desarrollo</h1>
      <p className="muted mb-5">No hay proveedor de email configurado (RESEND_API_KEY + MAIL_FROM). Los emails no se envían: se guardan aquí para poder probar los flujos en local.</p>
      {mails.length === 0 ? <p className="card">Vacío.</p> : (
        <ul className="space-y-3">
          {mails.map((m) => (
            <li key={m.id} className="card">
              <p className="text-sm text-muted">{m.created_at.slice(0, 19)} · para {m.to_email}</p>
              <p className="font-semibold">{m.subject}</p>
              <pre className="mt-2 whitespace-pre-wrap break-all text-sm">{m.body}</pre>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
