# DAYFLOW — Async Processing

> **Fase:** 02 · Trabajos en segundo plano.

## 1. Comparativa de soluciones

| Opción | Pros | Contras | Veredicto |
|---|---|---|---|
| **Cola en Postgres (pgmq / pg-boss) + worker Node** | Sin infraestructura extra; transaccional con el outbox; visibilidad SQL | Escala limitada por la BD; hay que operar el worker | **Elegida para MVP** |
| Inngest / Trigger.dev | Reintentos, pasos y observabilidad gestionados; serverless | Proveedor extra, coste por ejecución, datos pasan por terceros (DPA) | Plan B si el worker se vuelve carga operativa |
| BullMQ + Redis | Maduro, rápido | Redis extra que operar | No al inicio |
| Supabase Edge Functions + pg_cron | Cerca de la BD | Límites de duración; menos control de concurrencia | Solo tareas cortas |
| Vercel Cron | Trivial | No es una cola; sin reintentos | Solo como "despertador" |

> Las capacidades concretas de pgmq/pg-boss y su disponibilidad en el plan de Supabase elegido se verifican al implementar F0.

## 2. Tipos de job

| Job | Disparador | Timeout | Reintentos | Dedupe key | Concurrencia |
|---|---|---|---|---|---|
| `outbox.dispatch` | continuo (poll 1–2 s) | 30 s/lote | infinito con backoff | `event_id` | 1–2 workers |
| `scan.process` | `POST /scans` | 90 s | 2 (solo errores transitorios) | `sha256(media)` | limitada por cuota IA |
| `receipt.process` | `POST /receipts` | 90 s | 2 | `sha256(media)` | idem |
| `meal_plan.generate` | petición IA | 120 s | 1 | `plan_id + params_hash` | idem |
| `assistant.long` | planificación semanal | 120 s | 1 | `turn_id` | idem |
| `reminder.send` | cron cada minuto | 10 s | 3 | `reminder_id` | alta |
| `notify.push/email` | eventos | 10 s | 5 | `notification_id` | alta |
| `inventory.expiry_check` | cron diario por zona horaria | 5 min | 3 | `household_id + date` | baja |
| `account.export` | usuario | 10 min | 2 | `user_id + date` | 1 |
| `account.delete` | fin de periodo de gracia | 10 min | 5 | `user_id` | 1 |
| `media.retention` | cron diario | 10 min | 3 | `date` | 1 |
| `subscription.webhook` | webhook (Fase 07) | 30 s | 5 | `provider_event_id` | media |

## 3. Estados (visibles al usuario)

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> processing
  processing --> awaiting_confirmation: resultado listo
  processing --> failed: error definitivo / timeout
  processing --> queued: error transitorio (reintento)
  awaiting_confirmation --> completed: usuario confirma
  awaiting_confirmation --> cancelled: usuario descarta
  queued --> cancelled
  failed --> queued: reintento manual
  completed --> [*]
  cancelled --> [*]
```

- Cada estado tiene texto en la UI; `processing` muestra progreso por fases y nunca es indefinido (timeout → `failed` con mensaje y botón reintentar).
- Errores clasificados: `TRANSIENT` (red, 5xx, 429 del proveedor) → reintento; `PERMANENT` (imagen inválida, esquema imposible) → `failed` sin reintento; `QUOTA` → `failed` con CTA de plan.

## 4. Reglas
- **Reintentos** con backoff exponencial + jitter; nunca reintentar efectos no idempotentes.
- **Duplicados**: `dedupe_key` único en `ai_jobs`; reenviar la misma foto devuelve el job existente.
- **Visibilidad**: `FOR UPDATE SKIP LOCKED` / visibility timeout para que un worker caído libere el job.
- **Dead letter**: tras agotar reintentos → `failed` + alerta en Sentry + panel interno.
- **Rate limits del proveedor**: semáforo por proveedor en el worker; respeta `retry-after`.
- **Cancelación**: el usuario puede cancelar `queued`/`processing`; el worker comprueba la bandera antes de la llamada cara.
- **Monitorización**: profundidad de cola, edad del job más antiguo, tasa de fallo por tipo, latencia p50/p95.
