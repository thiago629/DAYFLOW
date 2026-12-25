import { headers } from "next/headers";
import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { addDependentAction, changeRoleAction, createHouseholdAction, createInvitationAction, removeDependentAction, removeMemberAction, revokeInvitationAction, transferOwnershipAction } from "@/server/actions";
import { getHousehold } from "@/core/domain/households";
import { Empty, ErrorBanner, Notice, PageHeader, SubNav, fmtDate } from "@/components/ui";
import { HOME_NAV } from "@/components/nav";

export const metadata = { title: "Hogar" };
const ROLE: Record<string, string> = { owner: "Propietario", admin: "Administrador", member: "Miembro" };

export default async function HouseholdPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const selected = b.households.find((h) => h.id === sp.h) ?? b.households[0];
    return { ...b, me: ctx.userId, house: selected ? await getHousehold(sql, ctx, selected.id) : null };
  });
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
  const canManage = d.house?.myRole === "owner" || d.house?.myRole === "admin";
  return (
    <>
      <PageHeader icon="home" tone="peach" title="Casa" subtitle="Lo que tienes, lo que gastas y quién vive contigo" />
      <SubNav items={HOME_NAV} active="/home/household" />
      <ErrorBanner code={sp.e} />
      {sp.joined && <Notice>Te has unido al hogar.</Notice>}
      {sp.transferred && <Notice>Propiedad transferida. Ahora eres administrador.</Notice>}
      {d.households.length > 1 && (
        <nav className="mb-4 flex flex-wrap gap-2" aria-label="Hogares">
          {d.households.map((x) => <Link key={x.id} href={`/home/household?h=${x.id}`} className={x.id === d.house?.id ? "btn py-1.5 text-sm" : "btn-ghost"}>{x.name}</Link>)}
        </nav>
      )}
      {!d.house ? <Empty icon="home" tone="peach">No perteneces a ningún hogar todavía.</Empty> : (
        <div className="space-y-5">
          <section className="card">
            <h2 className="h2 mb-3">{d.house.name} · miembros</h2>
            <ul className="divide-y divide-line">
              {d.house.members.map((m) => (
                <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className="flex-1">{m.display_name}{m.user_id === d.me && <span className="text-muted"> (tú)</span>}</span>
                  <span className="chip">{ROLE[m.role]}</span>
                  {d.house!.myRole === "owner" && m.user_id !== d.me && (
                    <form action={changeRoleAction} className="flex gap-1">
                      <input type="hidden" name="householdId" value={d.house!.id} /><input type="hidden" name="userId" value={m.user_id} />
                      <input type="hidden" name="role" value={m.role === "admin" ? "member" : "admin"} />
                      <button className="btn-ghost py-1">{m.role === "admin" ? "Quitar admin" : "Hacer admin"}</button>
                    </form>
                  )}
                  {m.role !== "owner" && (m.user_id === d.me || canManage) && (
                    <form action={removeMemberAction}>
                      <input type="hidden" name="householdId" value={d.house!.id} /><input type="hidden" name="userId" value={m.user_id} />
                      <input type="hidden" name="self" value={m.user_id === d.me ? "1" : "0"} />
                      <button className="btn-danger py-1">{m.user_id === d.me ? "Salir del hogar" : "Expulsar"}</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {d.house.myRole === "owner" && (
            <details className="card">
              <summary className="cursor-pointer font-medium">Transferir la propiedad</summary>
              {d.house.members.length < 2 ? <p className="muted mt-2">Necesitas otro miembro en el hogar para poder transferirlo.</p> : (
                <form action={transferOwnershipAction} className="mt-3 grid gap-2">
                  <input type="hidden" name="householdId" value={d.house.id} />
                  <p className="muted">La otra persona pasará a ser propietaria y tú quedarás como administrador. Necesario si quieres salir del hogar o borrar tu cuenta.</p>
                  <select name="userId" className="input" aria-label="Nuevo propietario" required>
                    {d.house.members.filter((m) => m.user_id !== d.me).map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
                  </select>
                  <label className="label" htmlFor="tr-confirm">Escribe TRANSFERIR para confirmar</label>
                  <input id="tr-confirm" name="confirm" className="input" required autoComplete="off" />
                  <div><button className="btn-danger">Transferir</button></div>
                </form>
              )}
            </details>
          )}

          {canManage && (
            <section className="card">
              <h2 className="h2 mb-2">Invitar</h2>
              {sp.invite ? (
                <div className="mb-3 rounded-xl bg-brand-soft p-3 text-sm">
                  <p className="mb-1 font-medium text-brand">Enlace de invitación (válido 7 días, un solo uso):</p>
                  <input readOnly className="input font-mono text-xs" value={`${origin}/invite/${sp.invite}`} aria-label="Enlace de invitación" />
                  <p className="mt-1 text-xs text-muted">Compártelo solo con la persona invitada. No se volverá a mostrar.</p>
                </div>
              ) : null}
              <form action={createInvitationAction} className="flex flex-wrap gap-2">
                <input type="hidden" name="householdId" value={d.house.id} />
                <select name="role" className="input w-auto" aria-label="Rol"><option value="member">Como miembro</option><option value="admin">Como administrador</option></select>
                <button className="btn">Crear enlace</button>
              </form>
              {d.house.invitations.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm">
                  {d.house.invitations.map((i) => (
                    <li key={i.id} className="flex items-center gap-2"><span className="flex-1 text-muted">Invitación ({ROLE[i.role]}) · caduca {fmtDate(i.expires_at)}</span>
                      <form action={revokeInvitationAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={`/home/household?h=${d.house!.id}`} /><button className="text-xs underline">Revocar</button></form></li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="card">
            <h2 className="h2 mb-1">Menores y personas a cargo</h2>
            <p className="muted mb-3">Perfiles sin cuenta (solo alias y franja de edad). Sus alergias se tienen en cuenta en los planes del hogar.</p>
            {d.house.dependents.length > 0 && (
              <ul className="mb-3 divide-y divide-line">
                {d.house.dependents.map((x) => (
                  <li key={x.id} className="flex items-center gap-2 py-2"><span className="flex-1">{x.alias} <span className="text-muted">· {x.age_band} años</span></span>
                    <Link className="link text-sm" href="/profile/diet">Alergias</Link>
                    <form action={removeDependentAction}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={`/home/household?h=${d.house!.id}`} /><button aria-label={`Eliminar ${x.alias}`} className="px-2 text-muted hover:text-danger">×</button></form></li>
                ))}
              </ul>
            )}
            <form action={addDependentAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="householdId" value={d.house.id} />
              <input name="alias" className="input w-40" placeholder="Alias" required maxLength={40} aria-label="Alias" />
              <select name="ageBand" className="input w-auto" aria-label="Edad">{["0-2", "3-5", "6-9", "10-12", "13-15", "16-17"].map((a) => <option key={a} value={a}>{a} años</option>)}</select>
              <button className="btn-ghost">Añadir</button>
            </form>
          </section>
        </div>
      )}
      <form action={createHouseholdAction} className="card mt-5 flex flex-wrap items-end gap-2">
        <div className="flex-1"><label className="label" htmlFor="hh-name">Crear otro hogar</label><input id="hh-name" name="name" className="input" required maxLength={60} placeholder="p. ej. Piso de estudiantes" /></div>
        <button className="btn-ghost">Crear</button>
      </form>
    </>
  );
}
