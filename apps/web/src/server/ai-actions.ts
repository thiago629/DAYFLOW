"use server";
import { read } from "./session";
import { base } from "./loaders";
import { complete, DAY_SUMMARY_SYSTEM } from "@/core/ai/gateway";
import { listEvents, listTasks, localToUtc } from "@/core/domain/planner";
import { addDays, todayISO } from "@/core/domain/common";
import { audit } from "@/core/domain/common";
import { ERROR_MESSAGES } from "@/core/errors";
import { toDomainError } from "@/core/errors";

export type AiState = { text?: string; error?: string };

// Límite simple por proceso: 20 resúmenes/hora por usuario (coste controlado).
const usage = new Map<string, number[]>();

export async function daySummaryAction(_prev: AiState): Promise<AiState> {
  try {
    const payload = await read(async (sql, ctx) => {
      const now = Date.now();
      const recent = (usage.get(ctx.userId) ?? []).filter((t) => now - t < 3_600_000);
      if (recent.length >= 20) return null;
      usage.set(ctx.userId, [...recent, now]);
      const b = await base(sql, ctx);
      const today = todayISO(b.tz);
      const tasks = await listTasks(sql, ctx, { status: "open", dueUntil: today });
      const events = await listEvents(sql, ctx, localToUtc(`${today}T00:00`, b.tz), localToUtc(`${addDays(today, 1)}T00:00`, b.tz));
      const fmt = (iso: string) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: b.tz }).format(new Date(iso));
      await audit(sql, ctx, "ai.day_summary_requested");
      // Minimización: solo títulos, prioridades y horas. Sin nombres de otras personas ni datos de salud.
      return [
        `Fecha: ${today}`,
        `Tareas: ${tasks.map((t) => `${t.title} (prioridad ${t.priority}${t.due_date && t.due_date < today ? ", vencida" : ""})`).join("; ") || "ninguna"}`,
        `Eventos: ${events.map((e) => `${fmt(e.starts_at)}-${fmt(e.ends_at)} ${e.title}`).join("; ") || "ninguno"}`,
      ].join("\n");
    });
    if (payload === null) return { error: ERROR_MESSAGES.RATE_LIMITED };
    const r = await complete(DAY_SUMMARY_SYSTEM, `<datos>\n${payload}\n</datos>`);
    return { text: r.text };
  } catch (e) {
    return { error: ERROR_MESSAGES[toDomainError(e).code] };
  }
}
