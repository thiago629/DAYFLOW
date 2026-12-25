import Link from "next/link";
import { notFound } from "next/navigation";
import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { addItemsAction, archiveListAction, clearCompletedAction, deleteItemAction, deleteListAction, moveToInventoryAction, toggleItemAction } from "@/server/actions";
import { CATEGORY_LABELS, LIST_TYPES, getList } from "@/core/domain/lists";
import { formatMoney } from "@/core/domain/budget";
import { Empty, ErrorBanner, Notice, ScopeTag } from "@/components/ui";

export const metadata = { title: "Lista" };

const ORIGIN: Record<string, string> = { meal_plan: "plan", rule: "sugerida", ai: "IA" };

export default async function ListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    try { return { ...b, ...(await getList(sql, ctx, id)) }; } catch { return null; }
  });
  if (!d) notFound();
  const open = d.items.filter((i) => !i.completed_at);
  const done = d.items.filter((i) => i.completed_at);
  const groups = new Map<string, typeof open>();
  for (const it of open) groups.set(it.category, [...(groups.get(it.category) ?? []), it]);
  const estimate = open.reduce((s, i) => s + (i.estimated_price_minor ?? 0), 0);
  const fmtQty = (q: string | null, u: string | null) => {
    if (!q) return "";
    const n = Number(q);
    if (u === "g" && n >= 1000) return `${+(n / 1000).toFixed(2)} kg`;
    if (u === "ml" && n >= 1000) return `${+(n / 1000).toFixed(2)} l`;
    return `${+n.toFixed(1)} ${u ?? ""}`;
  };
  return (
    <>
      <header className="mb-5">
        <Link href="/lists" className="link text-sm">← Listas</Link>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div><h1 className="h1">{d.list.title}</h1><p className="muted">{LIST_TYPES[d.list.list_type as keyof typeof LIST_TYPES]}{estimate > 0 && ` · estimado ${formatMoney(estimate)}`}</p></div>
          <ScopeTag householdId={d.list.household_id} households={d.households} />
        </div>
      </header>
      <ErrorBanner code={sp.e} />
      {sp.moved && <Notice>{sp.moved} productos pasados al inventario.</Notice>}
      {d.list.linked_plan_id && <Notice>Los productos marcados como «plan» los mantiene LIFE SYNC según el <Link className="underline" href={`/plan/meals/${d.list.linked_plan_id}`}>plan de comidas</Link>. Lo que añadas a mano no se toca.</Notice>}

      <form action={addItemsAction} className="mb-5 flex gap-2">
        <input type="hidden" name="listId" value={id} />
        <input name="text" className="input" required maxLength={2000} placeholder="leche, 2 kg de arroz y pan" aria-label="Añadir productos (separados por comas)" />
        <button className="btn">Añadir</button>
      </form>

      {open.length === 0 ? <Empty icon="list" tone="sky">Lista vacía. Escribe varios productos separados por comas.</Empty> : (
        <div className="space-y-4">
          {[...groups.entries()].map(([cat, items]) => (
            <section key={cat} className="card py-2">
              <h2 className="py-1 text-xs font-semibold uppercase tracking-wide text-muted">{CATEGORY_LABELS[cat] ?? cat}</h2>
              <ul className="divide-y divide-line">
                {items.map((it) => (
                  <li key={it.id} className="flex items-center gap-3 py-2">
                    <form action={toggleItemAction}><input type="hidden" name="listId" value={id} /><input type="hidden" name="id" value={it.id} /><input type="hidden" name="done" value="1" />
                      <button aria-label={`Marcar ${it.name}`} className="size-6 rounded-md border-2 border-line hover:border-brand" /></form>
                    <span className="flex-1 text-[15px]">{it.name}{it.quantity && <span className="text-muted"> · {fmtQty(it.quantity, it.unit)}</span>}
                      {it.assignee_name && <span className="text-xs text-muted"> · {it.assignee_name}</span>}</span>
                    {ORIGIN[it.origin] && <span className="chip">{ORIGIN[it.origin]}</span>}
                    <form action={deleteItemAction}><input type="hidden" name="listId" value={id} /><input type="hidden" name="id" value={it.id} />
                      <button aria-label={`Eliminar ${it.name}`} className="px-2 text-muted hover:text-danger">×</button></form>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {done.length > 0 && (
        <section className="card mt-5">
          <h2 className="h2 mb-2">En el carro ({done.length})</h2>
          <form action={moveToInventoryAction} id="move-form">
            <input type="hidden" name="listId" value={id} />
            <ul className="divide-y divide-line">
              {done.map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-2 text-muted">
                  <input type="checkbox" name="itemIds" value={it.id} defaultChecked={d.list.list_type === "grocery"} aria-label={`Pasar ${it.name} al inventario`} className="size-4 accent-[--color-brand]" />
                  <span className="flex-1 line-through">{it.name}{it.quantity && ` · ${fmtQty(it.quantity, it.unit)}`}</span>
                </li>
              ))}
            </ul>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            <button form="move-form" className="btn">Pasar seleccionados al inventario</button>
            <form action={clearCompletedAction}><input type="hidden" name="listId" value={id} /><button className="btn-ghost">Quitar comprados</button></form>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {done.map((it) => (
              <li key={it.id}><form action={toggleItemAction}><input type="hidden" name="listId" value={id} /><input type="hidden" name="id" value={it.id} /><input type="hidden" name="done" value="0" />
                <button className="text-xs text-muted underline">Desmarcar {it.name}</button></form></li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-5">
        <form action={archiveListAction}><input type="hidden" name="listId" value={id} /><input type="hidden" name="status" value={d.list.status === "active" ? "archived" : "active"} />
          <button className="btn-ghost">{d.list.status === "active" ? "Archivar lista" : "Restaurar lista"}</button></form>
        <details className="relative"><summary className="btn-danger cursor-pointer list-none">Eliminar lista</summary>
          <form action={deleteListAction} className="mt-2 rounded-xl border border-danger/30 bg-white p-3 text-sm">
            <input type="hidden" name="listId" value={id} /><p className="mb-2">Se borrará la lista y todos sus productos. No se puede deshacer.</p>
            <button className="btn-danger">Sí, eliminar</button></form></details>
      </div>
    </>
  );
}
