import { read } from "@/server/session";
import { base } from "@/server/loaders";
import { addInventoryAction, adjustInventoryAction, deleteInventoryAction, inventoryStateAction } from "@/server/actions";
import { listInventory, listLocations } from "@/core/domain/inventory";
import { Empty, ErrorBanner, PageHeader, ScopeSelect, SubNav } from "@/components/ui";
import { HOME_NAV } from "@/components/nav";

export const metadata = { title: "Inventario" };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const d = await read(async (sql, ctx) => {
    const b = await base(sql, ctx);
    const [items, locations] = await Promise.all([listInventory(sql, ctx), listLocations(sql, ctx)]);
    return { ...b, items, locations };
  });
  const groups = new Map<string, typeof d.items>();
  for (const it of d.items) groups.set(it.location_name ?? "Sin ubicación", [...(groups.get(it.location_name ?? "Sin ubicación") ?? []), it]);
  return (
    <>
      <PageHeader icon="home" tone="peach" title="Casa" subtitle="Lo que tienes, lo que gastas y quién vive contigo" />
      <SubNav items={HOME_NAV} active="/home" />
      <ErrorBanner code={sp.e} />
      <form action={addInventoryAction} className="card mb-5 grid gap-3 md:grid-cols-6">
        <h2 className="h2 md:col-span-6">Añadir al inventario</h2>
        <div className="md:col-span-3"><label className="label" htmlFor="i-name">Producto</label><input id="i-name" name="name" className="input" required maxLength={80} placeholder="p. ej. Leche" /></div>
        <div className="md:col-span-3"><label className="label">Para</label><ScopeSelect households={d.households} /></div>
        <div><label className="label" htmlFor="i-qty">Cantidad</label><input id="i-qty" name="quantity" inputMode="decimal" className="input" placeholder="opcional" /></div>
        <div><label className="label" htmlFor="i-unit">Unidad</label><select id="i-unit" name="unit" className="input"><option value="ud">ud</option><option value="g">g</option><option value="ml">ml</option></select></div>
        <div className="md:col-span-2"><label className="label" htmlFor="i-loc">Ubicación</label>
          <select id="i-loc" name="locationId" className="input"><option value="">—</option>{d.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        <div className="md:col-span-2"><label className="label" htmlFor="i-exp">Caducidad</label><input id="i-exp" name="expiryDate" type="date" className="input" /></div>
        <p className="muted md:col-span-6">Si no indicas cantidad, se guarda como «desconocida» y no se descuenta de las compras del plan.</p>
        <div className="md:col-span-6"><button className="btn">Añadir</button></div>
      </form>
      {d.items.length === 0 ? <Empty icon="fridge" tone="rose">El inventario está vacío. También puedes pasar productos aquí desde una lista de la compra.</Empty> : (
        <div className="space-y-4">
          {[...groups.entries()].map(([loc, items]) => (
            <section key={loc} className="card">
              <h2 className="h2 mb-2">{loc}</h2>
              <ul className="divide-y divide-line">
                {items.map((it) => (
                  <li key={it.id} className="py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex-1 text-[15px]">{it.name}
                        {it.state === "low" && <span className="ml-2 chip bg-warn-soft text-warn">queda poco</span>}
                        {it.days_to_expiry !== null && it.days_to_expiry <= 3 && <span className={`ml-2 chip ${it.days_to_expiry < 0 ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}`}>{it.days_to_expiry < 0 ? "caducado" : it.days_to_expiry === 0 ? "caduca hoy" : `caduca en ${it.days_to_expiry} d`}</span>}
                      </span>
                      <span className="text-sm tabular-nums text-muted">{it.quantity_status === "confirmed" ? `${+Number(it.quantity).toFixed(1)} ${it.unit}` : "cantidad desconocida"}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <form action={adjustInventoryAction} className="flex gap-1">
                        <input type="hidden" name="id" value={it.id} />
                        <input name="quantity" inputMode="decimal" defaultValue={it.quantity ? +Number(it.quantity).toFixed(1) : ""} className="input w-20 py-1 text-sm" aria-label={`Cantidad de ${it.name}`} required />
                        <select name="unit" defaultValue={it.unit ?? "ud"} className="input w-auto py-1 text-sm" aria-label="Unidad"><option>ud</option><option>g</option><option>ml</option></select>
                        <button className="btn-ghost py-1">Ajustar</button>
                      </form>
                      {it.state !== "low" && <form action={inventoryStateAction}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="state" value="low" /><button className="btn-ghost py-1">Queda poco</button></form>}
                      <form action={inventoryStateAction}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="state" value="finished" /><button className="btn-ghost py-1">Se acabó</button></form>
                      <form action={inventoryStateAction}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="state" value="discarded" /><button className="btn-ghost py-1">Tirado</button></form>
                      <form action={deleteInventoryAction}><input type="hidden" name="id" value={it.id} /><button aria-label={`Eliminar ${it.name}`} className="px-2 text-muted hover:text-danger">×</button></form>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
