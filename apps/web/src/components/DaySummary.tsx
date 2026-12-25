"use client";
import { useActionState } from "react";
import { daySummaryAction, type AiState } from "@/server/ai-actions";

export function DaySummary() {
  const [state, action, pending] = useActionState<AiState>(daySummaryAction, {});
  return (
    <form action={action} className="space-y-3">
      <button className="btn" disabled={pending}>{pending ? "Pensando…" : "Resumir mi día"}</button>
      {state.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state.text && (
        <div aria-live="polite" className="rounded-xl bg-paper p-3 text-sm whitespace-pre-wrap">
          {state.text}
          <p className="mt-2 text-xs text-muted">Generado por IA a partir de tus tareas y eventos. Puede contener errores.</p>
        </div>
      )}
    </form>
  );
}
