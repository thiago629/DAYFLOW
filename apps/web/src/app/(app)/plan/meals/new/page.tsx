import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createMealPlanAction } from "@/server/actions";
import { listRestrictions } from "@/core/domain/profile";
import { ALLERGEN_DISCLAIMER, SLOT_LABELS } from "@/core/domain/meals";
import { addDays, todayISO } from "@/core/domain/common";
import { ErrorBanner, Notice, PageHeader, ScopeSelect } from "@/components/ui";

export const metadata = { title: "Nuevo plan de comidas" };

export default async function NewMealPlan({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => ({ ...(await base(sql, ctx)), restrictions: await listRestrictions(sql, ctx) }));
  const today = todayISO(d.tz);
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const nextMonday = addDays(today, dow === 0 ? 0 : 7 - dow);
  const allergies = d.restrictions.filter((r) => r.allergen_code);
  return (
    <>
      <PageHeader icon="meal" tone="peach" title="Nuevo plan de comidas" />
      {sp.e === "BUSINESS_RULE" ? <Notice tone="warn">No hay recetas compatibles con todas las alergias registradas para esas comidas. Prueba con otras franjas.</Notice> : <ErrorBanner code={sp.e} />}
      <form action={createMealPlanAction} className="card grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2"><label className="label" htmlFor="m-name">Nombre</label><input id="m-name" name="name" className="input" defaultValue="Plan semanal" maxLength={80} /></div>
        <div><label className="label" htmlFor="m-start">Empieza</label><input id="m-start" name="startDate" type="date" className="input" defaultValue={nextMonday} required /></div>
        <div><label className="label" htmlFor="m-days">Días</label><input id="m-days" name="days" type="number" min={1} max={14} defaultValue={7} className="input" /></div>
        <div><label className="label" htmlFor="m-ad">Adultos</label><input id="m-ad" name="adults" type="number" min={0} max={20} defaultValue={2} className="input" /></div>
        <div><label className="label" htmlFor="m-ch">Niños</label><input id="m-ch" name="children" type="number" min={0} max={20} defaultValue={0} className="input" /></div>
        <div><label className="label" htmlFor="m-bud">Presupuesto orientativo (€, opcional)</label><input id="m-bud" name="budget" inputMode="decimal" className="input" placeholder="p. ej. 80" /></div>
        <div><label className="label">Para</label><ScopeSelect households={d.households} /></div>
        <fieldset className="md:col-span-2">
          <legend className="label">Comidas a planificar</legend>
          <div className="flex flex-wrap gap-3">
            {(Object.keys(SLOT_LABELS) as (keyof typeof SLOT_LABELS)[]).map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" name="slots" value={s} defaultChecked={s === "lunch" || s === "dinner"} className="size-4 accent-[--color-brand]" />{SLOT_LABELS[s]}</label>
            ))}
          </div>
        </fieldset>
        <div className="md:col-span-2 rounded-xl bg-paper p-3 text-sm">
          {allergies.length > 0
            ? <>Se excluirán recetas con: <strong>{[...new Set(allergies.map((a) => a.label))].join(", ")}</strong> (incluye «puede contener trazas»).</>
            : <>No hay alergias registradas. <Link className="link" href="/profile/diet">Añádelas en tu perfil</Link> para que el plan las respete.</>}
          <p className="mt-2 text-xs text-muted">{ALLERGEN_DISCLAIMER}</p>
        </div>
        <div className="md:col-span-2"><button className="btn">Generar plan</button></div>
        <p className="text-xs text-muted md:col-span-2">El plan se genera con reglas deterministas a partir de recetas revisadas (sin IA). Los costes son estimaciones orientativas, no precios reales.</p>
      </form>
    </>
  );
}
