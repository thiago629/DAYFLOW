import Link from "next/link";
import { verifyEmailAction } from "@/server/actions";
import { ErrorBanner } from "@/components/ui";

export const metadata = { title: "Confirmar email" };

// La confirmación se hace con un botón (POST): los escáneres de enlaces del correo no la consumen por accidente.
export default async function VerifyPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <p className="mb-6 text-sm font-semibold tracking-widest text-brand">DAYFLOW</p>
      <h1 className="h1 mb-5">Confirmar email</h1>
      <ErrorBanner code={sp.e} />
      <form action={verifyEmailAction} className="card space-y-3">
        <input type="hidden" name="token" value={decodeURIComponent(token)} />
        <p>Pulsa el botón para confirmar que este email es tuyo.</p>
        <button className="btn w-full">Confirmar mi email</button>
      </form>
      <p className="muted mt-5 text-center"><Link className="link" href="/today">Ir a DAYFLOW</Link></p>
    </main>
  );
}
