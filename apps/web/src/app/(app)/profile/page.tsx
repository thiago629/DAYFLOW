import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { deleteAccountAction, logoutAction, updateProfileAction } from "@/server/actions";
import { ErrorBanner, Notice, PageHeader } from "@/components/ui";
import { aiConfigured } from "@/core/ai/gateway";

export const metadata = { title: "Perfil" };
const ZONES = ["Europe/Madrid", "Atlantic/Canary", "Europe/Lisbon", "Europe/London", "Europe/Paris", "America/Mexico_City", "America/Bogota", "America/Argentina/Buenos_Aires", "America/New_York", "UTC"];

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(base);
  const zones = ZONES.includes(d.profile.timezone) ? ZONES : [d.profile.timezone, ...ZONES];
  return (
    <>
      <PageHeader icon="user" tone="violet" title="Perfil" />
      {sp.e === "BUSINESS_RULE" ? <Notice tone="warn">Eres propietario de un hogar con más miembros. Hazle administrador a otra persona y pide que te sustituya antes de borrar tu cuenta.</Notice> : <ErrorBanner code={sp.e} />}
      {sp.ok && <Notice>Cambios guardados.</Notice>}
      <div className="space-y-5">
        <form action={updateProfileAction} className="card space-y-3">
          <h2 className="h2">Tus datos</h2>
          <div><label className="label" htmlFor="p-name">Nombre</label><input id="p-name" name="displayName" className="input" defaultValue={d.profile.display_name} required maxLength={60} /></div>
          <div><label className="label" htmlFor="p-tz">Zona horaria</label><select id="p-tz" name="timezone" className="input" defaultValue={d.profile.timezone}>{zones.map((z) => <option key={z}>{z}</option>)}</select></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="shareDiet" defaultChecked={d.profile.share_diet_with_household} className="mt-0.5 size-4 accent-[--color-brand]" />
            <span>Compartir mis alergias con mi hogar para que los planes de comidas compartidos las respeten.<span className="block text-xs text-muted">Los demás miembros verán qué alérgenos evitas. Desactivado por defecto.</span></span></label>
          <button className="btn">Guardar</button>
        </form>

        <section className="card">
          <h2 className="h2 mb-2">Más</h2>
          <ul className="space-y-2 text-sm">
            <li><Link className="link" href="/profile/diet">Alergias, intolerancias y preferencias</Link></li>
            <li><Link className="link" href="/home/household">Mi hogar y miembros</Link></li>
            <li><Link className="link" href="/assistant">Asistente IA</Link> <span className="text-muted">· {aiConfigured() ? "configurado" : "no configurado"}</span></li>
          </ul>
        </section>

        <section className="card space-y-3">
          <h2 className="h2">Privacidad</h2>
          <p className="muted">Puedes descargar todos tus datos personales en formato JSON.</p>
          <a className="btn-ghost" href="/api/export" download>Descargar mis datos</a>
          <details className="rounded-xl border border-danger/30 p-3">
            <summary className="cursor-pointer text-sm font-medium text-danger">Eliminar mi cuenta</summary>
            <form action={deleteAccountAction} className="mt-3 space-y-2 text-sm">
              <p>Se borrarán tu cuenta y tus datos personales. Los elementos que creaste en un hogar compartido se conservan para el resto de miembros, sin tu nombre. Esta acción no se puede deshacer.</p>
              <label className="label" htmlFor="del-confirm">Escribe ELIMINAR para confirmar</label>
              <input id="del-confirm" name="confirm" className="input" required pattern="ELIMINAR" autoComplete="off" />
              <button className="btn-danger">Eliminar definitivamente</button>
            </form>
          </details>
        </section>

        <div className="flex flex-wrap gap-2">
          <form action={logoutAction}><button className="btn-ghost">Cerrar sesión</button></form>
          <form action={logoutAction}><input type="hidden" name="all" value="1" /><button className="btn-ghost">Cerrar sesión en todos los dispositivos</button></form>
        </div>
      </div>
    </>
  );
}
