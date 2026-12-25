import Link from "next/link";
import { forgotPasswordAction } from "@/server/actions";
import { ErrorBanner, Notice } from "@/components/ui";

export const metadata = { title: "Recuperar contraseña" };

export default async function ForgotPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="h1 mb-5">Recuperar contraseña</h1>
      <ErrorBanner code={sp.e} />
      {sp.sent ? (
        <Notice>Si existe una cuenta con ese email, te hemos enviado un enlace para elegir una contraseña nueva. Caduca en 60 minutos.</Notice>
      ) : (
        <form action={forgotPasswordAction} className="card space-y-4">
          <div><label className="label" htmlFor="email">Email de tu cuenta</label><input className="input" id="email" name="email" type="email" autoComplete="email" required /></div>
          <button className="btn w-full">Enviar enlace</button>
        </form>
      )}
      <p className="muted mt-5 text-center"><Link className="link" href="/login">Volver a entrar</Link></p>
    </>
  );
}
