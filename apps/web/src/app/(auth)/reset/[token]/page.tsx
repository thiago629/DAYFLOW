import Link from "next/link";
import { resetPasswordAction } from "@/server/actions";
import { getDb } from "@/server/db";
import { resetTokenValid } from "@/core/auth";
import { ErrorBanner } from "@/components/ui";

export const metadata = { title: "Nueva contraseña" };

export default async function ResetPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const valid = await resetTokenValid(await getDb(), decodeURIComponent(token));
  return (
    <>
      <h1 className="h1 mb-5">Elige una contraseña nueva</h1>
      {sp.e === "MISMATCH" ? <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">Las contraseñas no coinciden.</p> : <ErrorBanner code={sp.e} />}
      {!valid ? (
        <p className="card">Este enlace no es válido, ya se usó o ha caducado. <Link className="link" href="/forgot">Pide uno nuevo</Link>.</p>
      ) : (
        <form action={resetPasswordAction} className="card space-y-4">
          <input type="hidden" name="token" value={decodeURIComponent(token)} />
          <div><label className="label" htmlFor="pw">Contraseña nueva (mínimo 10 caracteres)</label><input className="input" id="pw" name="password" type="password" minLength={10} autoComplete="new-password" required /></div>
          <div><label className="label" htmlFor="pw2">Repítela</label><input className="input" id="pw2" name="password2" type="password" minLength={10} autoComplete="new-password" required /></div>
          <button className="btn w-full">Guardar contraseña</button>
          <p className="muted">Al guardarla se cerrarán todas tus sesiones abiertas.</p>
        </form>
      )}
    </>
  );
}
