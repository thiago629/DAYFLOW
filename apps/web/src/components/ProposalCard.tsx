import { decideProposalAction } from "@/server/actions";
import { describeChange } from "@/core/assistant/describe";
import type { ProposalRow } from "@/core/life-sync/engine";
import type { Change } from "@/core/life-sync/executors";

/** Tarjeta de propuesta. Las del asistente muestran cada acción con casilla para aceptar solo una parte. */
export function ProposalCard({ p, back }: { p: ProposalRow; back: string }) {
  const changes = (p.changes ?? []) as Change[];
  const assistant = p.rule_code?.startsWith("assistant.") ?? false;
  return (
    <li id={`p-${p.id}`} className="rounded-xl bg-white p-3">
      <p className="text-sm">{p.summary}</p>
      <form action={decideProposalAction} className="mt-2">
        <input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={back} />
        {assistant && (
          <fieldset className="mb-2 space-y-1">
            <input type="hidden" name="partial" value="1" />
            <legend className="sr-only">Acciones propuestas</legend>
            {changes.map((c, i) => (
              <label key={i} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="sel" value={i} defaultChecked={c.confidence !== "baja"} className="mt-1" />
                <span>{describeChange(c)}</span>
              </label>
            ))}
            <p className="text-xs text-muted">Generado por IA: revisa antes de aceptar.</p>
          </fieldset>
        )}
        <div className="flex gap-2">
          <button name="accept" value="1" className="btn py-1.5 text-sm">{assistant ? "Aceptar marcadas" : "Aceptar"}</button>
          <button name="accept" value="0" className="btn-ghost">Descartar</button>
        </div>
      </form>
    </li>
  );
}
