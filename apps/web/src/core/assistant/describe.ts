import type { Change } from "../life-sync/executors";

const money = (v: unknown) => `${String(v).replace(".", ",")} €`;

/** Texto legible de un cambio propuesto (para que el usuario sepa exactamente qué acepta). */
export function describeChange(ch: Change, tzLabel = ""): string {
  const where = ch.scope && ch.scope !== "personal" ? " (hogar)" : "";
  switch (ch.op) {
    case "task.create": return `Tarea: «${ch.title}»${ch.dueDate ? ` para el ${ch.dueDate}` : ""}${where}`;
    case "event.create": return `Evento: «${ch.title}» ${String(ch.start).replace("T", " ")}–${String(ch.end).slice(11)}${tzLabel}${where}`;
    case "list.add_items": return `Lista de la compra${where}: ${(ch.items as string[]).join(", ")}`;
    case "expense.create": return `Gasto: ${money(ch.amount)}${ch.merchant ? ` en ${ch.merchant}` : ""} el ${ch.occurredOn}${where}`;
    case "workout.schedule": return `Entreno: «${ch.title}» ${String(ch.start).replace("T", " ")} (${ch.durationMin ?? 60} min)`;
    case "inventory.add": return `Inventario${where}: ${ch.name}${ch.quantity != null ? ` · ${ch.quantity} ${ch.unit ?? ""}` : ""}${ch.expiryDate ? ` · caduca ${ch.expiryDate}` : ""}${ch.confidence === "baja" ? " · confianza baja, revisa" : ""}`;
    case "calendar.move": return `Mover evento a ${String(ch.startsAt).slice(0, 16).replace("T", " ")} (UTC)`;
    case "list.add_item": return `Añadir «${ch.name}» a la lista de la compra`;
    default: return ch.op;
  }
}
