import { onboardingAction } from "@/server/actions";
import { read } from "@/server/session";
import { listMyHouseholds } from "@/core/domain/households";
import { getProfile } from "@/core/domain/profile";
import { redirect } from "next/navigation";
import { ErrorBanner } from "@/components/ui";

export const metadata = { title: "Empezar" };

export default async function Onboarding({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const [p, hs] = await read(async (sql, ctx) => [await getProfile(sql, ctx), await listMyHouseholds(sql, ctx)] as const);
  if (hs.length) redirect("/today");
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <h1 className="h1">Hola, {p.display_name}</h1>
      <p className="muted mt-1 mb-6">¿Cómo vas a usar DAYFLOW? Puedes cambiarlo cuando quieras.</p>
      <ErrorBanner code={sp.e} />
      <form action={onboardingAction} className="space-y-3">
        <label className="card flex cursor-pointer gap-3 has-checked:border-brand">
          <input type="radio" name="mode" value="household" defaultChecked className="mt-1 accent-[--color-brand]" />
          <span className="flex-1">
            <span className="h2 block">Con mi familia o compañeros de piso</span>
            <span className="muted">Listas, tareas, comidas e inventario compartidos.</span>
            <input name="householdName" className="input mt-3" placeholder="Nombre del hogar (p. ej. Casa)" defaultValue="Casa" maxLength={60} />
          </span>
        </label>
        <label className="card flex cursor-pointer gap-3 has-checked:border-brand">
          <input type="radio" name="mode" value="personal" className="mt-1 accent-[--color-brand]" />
          <span><span className="h2 block">Solo para mí</span><span className="muted">Podrás crear un hogar más adelante.</span></span>
        </label>
        <button className="btn w-full">Continuar</button>
      </form>
    </main>
  );
}
