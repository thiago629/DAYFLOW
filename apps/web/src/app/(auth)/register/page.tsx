import Link from "next/link";
import { registerAction } from "@/server/actions";
import { ErrorBanner } from "@/components/ui";

export const metadata = { title: "Crear cuenta" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="h1 mb-5">Crear cuenta</h1>
      {sp.e === "CONFLICT" ? <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">Ya existe una cuenta con ese email.</p> : <ErrorBanner code={sp.e} />}
      <form action={registerAction} className="card space-y-4">
        <input type="hidden" name="next" value={sp.next ?? ""} />
        {["utm_source", "utm_medium", "utm_campaign", "utm_content"].map((k) => sp[k] ? <input key={k} type="hidden" name={k} value={sp[k]} /> : null)}
        <div><label className="label" htmlFor="displayName">Tu nombre</label><input className="input" id="displayName" name="displayName" maxLength={60} required autoComplete="given-name" /></div>
        <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" required autoComplete="email" /></div>
        <div>
          <label className="label" htmlFor="password">Contraseña</label>
          <input className="input" id="password" name="password" type="password" minLength={10} required autoComplete="new-password" aria-describedby="pw-help" />
          <p id="pw-help" className="muted mt-1">Mínimo 10 caracteres.</p>
        </div>
        <button className="btn w-full">Crear cuenta</button>
        <p className="text-xs text-muted">Al crear la cuenta aceptas que DAYFLOW guarde los datos que introduzcas para organizar tu día. No vendemos tus datos ni usamos publicidad.</p>
      </form>
      <p className="muted mt-5 text-center">¿Ya tienes cuenta? <Link className="link" href="/login">Entrar</Link></p>
    </>
  );
}
