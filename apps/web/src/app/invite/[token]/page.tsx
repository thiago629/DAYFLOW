import Link from "next/link";
import { acceptInvitationAction } from "@/server/actions";
import { currentUserId } from "@/server/session";
import { ErrorBanner } from "@/components/ui";

export const metadata = { title: "Invitación" };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const user = await currentUserId();
  const next = `/invite/${encodeURIComponent(token)}`;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <p className="text-sm font-semibold tracking-widest text-brand">DAYFLOW</p>
      <h1 className="h1 mt-2 mb-2">Te han invitado a un hogar</h1>
      <p className="muted mb-6">Al unirte verás y podrás editar las listas, tareas, comidas e inventario compartidos de ese hogar. Tus datos personales siguen siendo privados.</p>
      <ErrorBanner code={sp.e} />
      {user ? (
        <form action={acceptInvitationAction}>
          <input type="hidden" name="token" value={token} />
          <button className="btn w-full">Unirme al hogar</button>
        </form>
      ) : (
        <div className="space-y-3">
          <Link className="btn w-full" href={`/register?next=${encodeURIComponent(next)}`}>Crear cuenta y unirme</Link>
          <Link className="btn-ghost w-full" href={`/login?next=${encodeURIComponent(next)}`}>Ya tengo cuenta</Link>
        </div>
      )}
    </main>
  );
}
