import Link from "next/link";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { createListAction } from "@/server/actions";
import { LIST_TYPES, listLists } from "@/core/domain/lists";
import { Empty, ErrorBanner, PageHeader, ScopeSelect, ScopeTag } from "@/components/ui";

export const metadata = { title: "Listas" };

export default async function ListsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const archived = sp.archived === "1";
  const d = await read(async (sql, ctx) => ({ ...(await base(sql, ctx)), lists: await listLists(sql, ctx, archived ? "archived" : "active") }));
  return (
    <>
      <PageHeader icon="list" tone="sky" title="Listas" subtitle="Compra, farmacia, viaje, recados…" />
      <ErrorBanner code={sp.e} />
      <form action={createListAction} className="card mb-5 grid gap-3 md:grid-cols-4">
        <div className="md:col-span-2"><label className="label" htmlFor="l-title">Nueva lista</label><input id="l-title" name="title" className="input" required maxLength={80} placeholder="p. ej. Súper del sábado" /></div>
        <div><label className="label" htmlFor="l-type">Tipo</label>
          <select id="l-type" name="listType" className="input">{Object.entries(LIST_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="label">Para</label><ScopeSelect households={d.households} /></div>
        <div className="md:col-span-4"><button className="btn">Crear lista</button></div>
      </form>
      {d.lists.length === 0 ? <Empty icon="list" tone="sky">{archived ? "No hay listas archivadas." : "Aún no tienes listas."}</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {d.lists.map((l) => (
            <li key={l.id}>
              <Link href={`/lists/${l.id}`} className="card block hover:border-brand/40">
                <div className="flex items-start justify-between gap-2">
                  <span className="h2">{l.title}</span><ScopeTag householdId={l.household_id} households={d.households} />
                </div>
                <p className="muted mt-1">{LIST_TYPES[l.list_type as keyof typeof LIST_TYPES]} · {l.open_count} pendientes{l.done_count ? ` · ${l.done_count} hechos` : ""}{l.linked_plan_id && " · del plan de comidas"}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-center text-sm"><Link className="link" href={archived ? "/lists" : "/lists?archived=1"}>{archived ? "Ver listas activas" : "Ver archivadas"}</Link></p>
    </>
  );
}
