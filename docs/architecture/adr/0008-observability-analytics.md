# ADR-0008 — Sentry para errores, PostHog UE para analítica

- **Estado:** Propuesto · **Fecha:** 2026-12-25

## Decisión
Sentry (Next + Node) con scrubbing de PII y sin session replay inicial. Logs JSON con pino. PostHog en región UE con autocaptura desactivada y eventos explícitos sin contenido sensible (Fase 07).

## Alternativas
Datadog/New Relic (coste), Plausible (solo web), Amplitude/Mixpanel (región/DPA a revisar).

## Consecuencias
+ Coste bajo al inicio, región UE. − Varias herramientas; métricas IA propias en BD.
