# ADR-0006 — LIFE SYNC: outbox transaccional + reglas deterministas + propuestas

- **Estado:** Propuesto · **Fecha:** 2026-12-25

## Decisión
Eventos de dominio insertados en `domain_events` en la misma transacción del cambio; dispatcher en el worker; reglas puras generan `action_proposals`; ejecución idempotente con `undo_payload`. Auto-aplicación (A1) solo para recálculo de items con `origin=meal_plan` y desasignaciones por expulsión; todo lo demás requiere confirmación (D8 provisional).

## Alternativas
- Triggers SQL que modifiquen otras tablas: opacos, difíciles de probar y deshacer.
- Llamadas directas entre módulos: acoplamiento.
- Agente IA que decida: no determinista ni auditable.

## Consecuencias
+ Trazable, idempotente, testeable. − Consistencia eventual (segundos) entre módulos; requiere worker activo.
