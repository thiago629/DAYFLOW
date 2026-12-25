# ADR-0007 — Capa IA propia, Anthropic como proveedor principal, residencia de datos

- **Estado:** Propuesto — **requiere revisión legal** · **Fecha:** 2026-12-25

## Contexto
Hace falta texto con tools, visión y (después) voz, intercambiable, con coste controlado. Verificado en docs oficiales (2026-12-25): la API directa de Anthropic ofrece `inference_geo` `global` (defecto) o `us` (×1,1); Bedrock y Vertex ofrecen endpoints regionales/multirregión (+10 %). La visión acepta JPEG/PNG/GIF/WebP.

## Decisión
`packages/ai` con interfaz `AIProvider`; adaptador Anthropic (Haiku 5.5 para clasificación, Sonnet 5.6 para asistente y visión, Opus 5.6 solo si la evaluación lo justifica). Segundo proveedor detrás de la misma interfaz tras evaluación. Sin failover silencioso en visión/finanzas.
Residencia: decidir antes de Fase 05 entre (a) API directa con DPA y garantías de transferencia internacional, o (b) Claude vía Bedrock/Vertex en región UE. Minimizar datos enviados en ambos casos.

## Consecuencias
+ Proveedor reemplazable, control de validación y auditoría. − Más código propio que usar un framework; decisión de residencia bloquea el lanzamiento de IA.
