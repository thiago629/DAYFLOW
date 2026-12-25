import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { addRestrictionAction, healthConsentAction, removeRestrictionAction } from "@/server/actions";
import { hasHealthConsent, listAllergens, listRestrictions } from "@/core/domain/profile";
import { ALLERGEN_DISCLAIMER } from "@/core/domain/meals";
import { Empty, ErrorBanner, PageHeader } from "@/components/ui";

export const metadata = { title: "Alergias y preferencias" };
const KIND: Record<string, string> = { allergy: "Alergia", intolerance: "Intolerancia", avoid: "Evitar", dislike: "No me gusta" };

export default async function DietPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const [consent, allergens, restrictions] = await Promise.all([hasHealthConsent(sql, ctx), listAllergens(sql), listRestrictions(sql, ctx)]);
    const dependents = (await sql.query<{ id: string; alias: string }>(`select id, alias from public.dependent_profiles order by created_at`)).rows;
    return { ...b, me: ctx.userId, consent, allergens, restrictions, dependents };
  });
  const whose = (r: (typeof d.restrictions)[number]) =>
    r.user_id === d.me ? "Tú" : r.dependent_id ? d.dependents.find((x) => x.id === r.dependent_id)?.alias ?? "Dependiente" : "Otro miembro";
  return (
    <>
      <Link href="/profile" className="link text-sm">← Perfil</Link>
      <PageHeader title="Alergias y preferencias" subtitle="Los planes de comidas nunca incluirán recetas con los alérgenos que registres." />
      <ErrorBanner code={sp.e} />
      {!d.consent ? (
        <section className="card space-y-3">
          <h2 className="h2">Consentimiento para datos de salud</h2>
          <p className="text-sm">Las alergias e intolerancias son datos de salud. Para guardarlas necesitamos tu consentimiento explícito. Solo se usan para filtrar recetas y avisarte; no se comparten con tu hogar salvo que lo actives en tu perfil, y puedes retirarlo cuando quieras (se borrarán).</p>
          <form action={healthConsentAction}><input type="hidden" name="granted" value="1" /><button className="btn">Doy mi consentimiento</button></form>
          <p className="text-xs text-muted">Sin consentimiento puedes usar DAYFLOW igualmente; los planes no filtrarán alérgenos.</p>
        </section>
      ) : (
        <div className="space-y-5">
          <form action={addRestrictionAction} className="card grid gap-3 md:grid-cols-4">
            <h2 className="h2 md:col-span-4">Añadir</h2>
            <div><label className="label" htmlFor="r-target">Para</label>
              <select id="r-target" name="target" className="input"><option value="me">Mí mismo/a</option>{d.dependents.map((x) => <option key={x.id} value={x.id}>{x.alias}</option>)}</select></div>
            <div><label className="label" htmlFor="r-kind">Tipo</label>
              <select id="r-kind" name="kind" className="input">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="md:col-span-2"><label className="label" htmlFor="r-all">Alérgeno (UE)</label>
              <select id="r-all" name="allergenCode" className="input"><option value="">— Otro (escribe abajo) —</option>{d.allergens.map((a) => <option key={a.code} value={a.code}>{a.name_es}</option>)}</select></div>
            <div className="md:col-span-4"><label className="label" htmlFor="r-label">Descripción (opcional)</label><input id="r-label" name="label" className="input" maxLength={60} placeholder="p. ej. cilantro" /></div>
            <div className="md:col-span-4"><button className="btn">Guardar</button></div>
            <p className="text-xs text-muted md:col-span-4">Solo los alérgenos de la lista UE se usan para filtrar recetas automáticamente. Lo que escribas como «otro» se guarda como recordatorio.</p>
          </form>
          <section className="card">
            <h2 className="h2 mb-3">Registradas</h2>
            {d.restrictions.length === 0 ? <Empty>Nada registrado.</Empty> : (
              <ul className="divide-y divide-line">
                {d.restrictions.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
                    <span className="flex-1"><strong>{r.label}</strong> <span className="text-muted">· {KIND[r.kind]} · {whose(r)}</span></span>
                    {(r.user_id === d.me || r.dependent_id) && (
                      <form action={removeRestrictionAction}><input type="hidden" name="id" value={r.id} /><button aria-label={`Eliminar ${r.label}`} className="px-2 text-muted hover:text-danger">×</button></form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="rounded-xl bg-warn-soft p-3 text-xs text-warn">{ALLERGEN_DISCLAIMER}</p>
          <form action={healthConsentAction}><input type="hidden" name="granted" value="0" /><button className="text-sm text-muted underline">Retirar consentimiento y borrar mis alergias</button></form>
        </div>
      )}
    </>
  );
}
