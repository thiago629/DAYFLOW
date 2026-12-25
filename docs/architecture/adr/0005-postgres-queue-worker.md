# ADR-0005 — Cola en Postgres + worker Node persistente

- **Estado:** Propuesto · **Fecha:** 2026-12-25

## Contexto
Visión, recibos, planes IA, recordatorios y outbox necesitan reintentos, timeouts y deduplicación.

## Decisión
pgmq o pg-boss (verificar disponibilidad en Supabase al implementar) en la misma BD; worker Node en Fly.io/Railway UE. Vercel Cron solo como disparador.

## Alternativas
Inngest/Trigger.dev (gestionados, coste y tercero extra), BullMQ+Redis (infra extra), Edge Functions (límites de duración).

## Consecuencias
+ Transaccional con el outbox, sin infraestructura extra. − Operar un worker; la cola compite con la carga OLTP a gran escala (revisar en >10k MAU).
