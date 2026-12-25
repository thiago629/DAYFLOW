"use client";
import { useActionState } from "react";
import { justTellAction, scanAction, type AssistantState } from "@/server/ai-actions";

type H = { id: string; name: string }[];

function ScopeField({ households }: { households: H }) {
  if (!households.length) return <input type="hidden" name="scope" value="personal" />;
  return (
    <select name="scope" className="input" aria-label="Para quién" defaultValue={households[0]!.id}>
      <option value="personal">Solo para mí</option>
      {households.map((h) => <option key={h.id} value={h.id}>Hogar · {h.name}</option>)}
    </select>
  );
}

function Result({ state }: { state: AssistantState }) {
  if (state.error) return <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>;
  if (!state.reply) return null;
  return (
    <p aria-live="polite" className="rounded-xl bg-paper px-3 py-2 text-sm">
      {state.reply}
      {state.proposalId && <> <a className="link" href={`#p-${state.proposalId}`}>Ver propuesta</a></>}
    </p>
  );
}

export function JustTellForm({ households }: { households: H }) {
  const [state, action, pending] = useActionState<AssistantState, FormData>(justTellAction, {});
  return (
    <form action={action} className="space-y-3">
      <label className="label" htmlFor="jt-text">Dímelo como se lo dirías a alguien</label>
      <textarea id="jt-text" name="text" className="input min-h-24" required minLength={2} maxLength={500}
        placeholder="p. ej. «Mañana a las 10 dentista, comprar leche y pan, y he gastado 23,40 en el súper»" />
      <div className="flex flex-wrap gap-2"><div className="flex-1"><ScopeField households={households} /></div>
        <button className="btn" disabled={pending}>{pending ? "Interpretando…" : "Proponer"}</button></div>
      <Result state={state} />
    </form>
  );
}

export function ScanForm({ households }: { households: H }) {
  const [state, action, pending] = useActionState<AssistantState, FormData>(scanAction, {});
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select name="mode" className="input w-auto" aria-label="Qué vas a escanear">
          <option value="pantry">Nevera o despensa</option>
          <option value="receipt">Ticket de compra</option>
        </select>
        <div className="flex-1"><ScopeField households={households} /></div>
      </div>
      <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required className="block w-full text-sm" aria-label="Foto" />
      <button className="btn" disabled={pending}>{pending ? "Analizando…" : "Analizar foto"}</button>
      <p className="text-xs text-muted">Máx. 5 MB. La foto se envía al proveedor de IA para analizarla y no se guarda en DAYFLOW.</p>
      <Result state={state} />
    </form>
  );
}
