import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAction } from "@/server/actions";
import { currentUserId } from "@/server/session";
import { ErrorBanner, Notice } from "@/components/ui";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (await currentUserId()) redirect(sp.next?.startsWith("/") ? sp.next : "/today");
  return (
    <>
      <h1 className="h1 mb-5">Entrar</h1>
      {sp.reset && <Notice>Contraseña cambiada. Entra con la nueva; las demás sesiones se han cerrado.</Notice>}
      {sp.deleted && <Notice>Tu cuenta y tus datos personales se han eliminado.</Notice>}
      <ErrorBanner code={sp.e === "UNAUTHENTICATED" ? undefined : sp.e} />
      {sp.e === "UNAUTHENTICATED" && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">Email o contraseña incorrectos.</p>}
      <form action={loginAction} className="card space-y-4">
        <input type="hidden" name="next" value={sp.next ?? ""} />
        <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="email" required /></div>
        <div><label className="label" htmlFor="password">Contraseña</label><input className="input" id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <button className="btn w-full">Entrar</button>
        <p className="text-center text-sm"><Link className="link" href="/forgot">¿Has olvidado tu contraseña?</Link></p>
      </form>
      <p className="muted mt-5 text-center">¿No tienes cuenta? <Link className="link" href={`/register${sp.next ? `?next=${encodeURIComponent(sp.next)}` : ""}`}>Crear cuenta</Link></p>
    </>
  );
}
