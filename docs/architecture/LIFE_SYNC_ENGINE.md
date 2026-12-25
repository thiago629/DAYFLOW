# DAYFLOW — LIFE SYNC ENGINE

> **Fase:** 02 · Diseño técnico del motor de coordinación. Núcleo determinista en Fase 04 (M8); asistencia IA en Fase 05.

## 1. Componentes

| Componente | Implementación |
|---|---|
| **Eventos de dominio** | Tipos TS + esquema Zod por evento en `packages/life-sync/events/` |
| **Outbox** | Tabla `domain_events`, insertada **en la misma transacción** que el cambio de negocio (función SQL o transacción en servicio) |
| **Dispatcher** | En el worker: lee eventos pendientes (`FOR UPDATE SKIP LOCKED`), los pasa a handlers, marca `processed_at` |
| **Reglas (handlers)** | Funciones puras `(event, snapshot) → Proposal[]` + metadatos (suscripciones, riesgo) |
| **Proposal Engine** | Persiste `action_proposals` con diff tipado; deduplica por `idempotency_key` |
| **Execution Engine** | Aplica acciones aceptadas vía servicios de dominio en transacción; guarda `undo_payload` |
| **Undo** | Aplica el inverso si los registros no cambiaron desde la ejecución (comprobación de `version`) |

## 2. Catálogo inicial de eventos

| Evento | Emisor | Payload mínimo |
|---|---|---|
| `TaskCreated` / `TaskUpdated` / `TaskCompleted` | planner | `taskId, scope, dueAt?, changedFields` |
| `CalendarEventCreated` / `Updated` / `Deleted` | planner | `eventId, scope, startsAt, endsAt, prev?` |
| `MealPlanCreated` / `Updated` / `Confirmed` | meals | `planId, scope, version, changedItems` |
| `RecipeChanged` | meals | `recipeId, version` |
| `ShoppingListCreated` / `Updated` | lists | `listId, scope` |
| `ShoppingItemCompleted` | lists | `listId, itemId, ingredientId?` |
| `InventoryItemUpdated` | inventory | `itemId, scope, delta?, source` |
| `ScanConfirmed` | inventory | `scanId, itemIds` |
| `ReceiptConfirmed` | receipts | `receiptId, scope, totalMinor, lineIds` |
| `ExpenseRecorded` / `BudgetUpdated` | budget | `budgetId, period` |
| `WorkoutScheduled` | fitness | `sessionId, eventId` |
| `MemberRemoved` | households | `householdId, userId` |

Sobre común: `id, type, version, occurred_at, actor {kind, userId?}, scope {userId|householdId}, correlation_id, causation_id`.

## 3. Flujo

```mermaid
flowchart TD
  A[Servicio de dominio] -->|tx: cambio + INSERT domain_events| DB[(Postgres)]
  DB --> D[Dispatcher en worker<br/>SKIP LOCKED, lotes]
  D --> X{¿Ya procesado<br/>event_id?}
  X -->|sí| END1[descartar]
  X -->|no| R[Reglas suscritas]
  R --> L{¿Cadena causal<br/>contiene la regla<br/>o profundidad > 3?}
  L -->|sí| END2[ignorar + métrica]
  L -->|no| P[Proposal Engine]
  P --> K{Riesgo}
  K -->|A1 y usuario lo permite| E[Execution Engine]
  K -->|A2/A3| S[Sugerencia pendiente<br/>TODAY + notificación]
  S -->|aceptar| E
  E -->|tx: cambios + nuevos eventos con causation_id| DB
  E --> AU[audit_logs + action_executions]
```

## 4. Reglas iniciales (M8)

| Código | Disparador | Comportamiento | Riesgo |
|---|---|---|---|
| `meal_plan.sync_shopping` | `MealPlanConfirmed`, `MealPlanUpdated`, `RecipeChanged` | Calcula requisitos del plan − inventario confirmado; diff contra items `origin=meal_plan` de la lista vinculada; nunca toca items manuales | A1 (si lista generada por el plan) / A2 |
| `inventory.update_shortfalls` | `InventoryItemUpdated`, `ScanConfirmed` | Recalcula faltantes del plan activo → misma regla de lista | A1/A2 |
| `receipt.record_expense` | `ReceiptConfirmed` | Crea `expense` (el usuario ya confirmó) | A3 confirmado en origen |
| `receipt.propose_inventory` | `ReceiptConfirmed` | Propuesta de altas por línea | A2 |
| `shopping.propose_inventory` | `ShoppingItemCompleted` (lote al cerrar compra) | Propuesta de altas | A2 |
| `calendar.detect_conflicts` | `CalendarEvent*`, `WorkoutScheduled` | Solapamientos con eventos, entrenos y comidas con tiempo de cocina → sugerencia con alternativa | A2 |
| `budget.food_over_plan` | `BudgetUpdated`, `MealPlanConfirmed` | Si coste estimado del plan > presupuesto restante → sugerencia | A0 (informativa) |
| `household.member_removed` | `MemberRemoved` | Desasigna items/tareas asignados al ex-miembro | A1 (sistema) |

## 5. Garantías

| Garantía | Mecanismo |
|---|---|
| No se pierden eventos | Outbox en la misma transacción |
| Entrega al menos una vez | Dispatcher reintenta hasta `processed_at` |
| Efectos exactamente una vez (lógicos) | `processed_events(rule_code, event_id)` único + `idempotency_key` en propuestas/ejecuciones |
| Sin bucles | `causation_id` + profundidad máxima + reglas no reaccionan a eventos con `actor.kind='rule'` de sí mismas |
| Sin carreras | `version` (optimistic locking) en planes/listas; ejecución verifica versiones del snapshot; si cambiaron → propuesta `superseded` y se recalcula |
| Atomicidad | Ejecución de una acción = una transacción; propuesta compuesta = acciones independientes con resultado parcial explícito |
| Trazabilidad | `audit_logs` con actor (`user|rule|assistant`), propuesta, ejecución |
| Fallos | Handler que falla → reintento con backoff (3) → `failed` + alerta; el evento queda visible para reproceso |

## 6. Ejemplo: recibo confirmado (10 pasos del brief)

```mermaid
sequenceDiagram
  participant U as Usuario
  participant R as receipts
  participant DB as Postgres
  participant LS as LIFE SYNC
  participant B as budget
  participant I as inventory
  participant L as lists
  U->>R: 1-3 subir, extraer, revisar
  U->>R: 4 confirmar (Idempotency-Key)
  R->>DB: tx: receipt.confirmed + ReceiptConfirmed
  DB-->>LS: evento
  LS->>B: 5 receipt.record_expense → expense + BudgetUpdated
  LS-->>U: 6 propuesta altas inventario (A2)
  U->>LS: acepta 8 de 12 líneas
  LS->>I: 7 alta solo de lo confirmado → InventoryItemUpdated
  LS->>L: 8 inventory.update_shortfalls → diff lista (A1)
  B-->>U: 9 resumen de presupuesto actualizado
  LS->>DB: 10 audit + executions
```

## 7. Qué puede ser automático vs. con aprobación

| Automático (A0/A1, configurable) | Siempre con aprobación (A2/A3) |
|---|---|
| Recalcular cantidades de items generados por el plan | Mover/borrar eventos o tareas |
| Desasignar items de un ex-miembro | Cambiar el menú |
| Mostrar avisos y resúmenes | Altas/bajas de inventario |
| | Cualquier gasto o dato financiero |
| | Cualquier eliminación |
| | Cambios sobre datos compartidos iniciados por IA |

## 8. Integración con IA (Fase 05)
Reglas que detectan un problema sin solución trivial (p. ej. semana con 5 conflictos) pueden pedir al workflow `plan.weekly` una propuesta; la salida pasa por los mismos validadores (solapamientos reales, alérgenos, presupuesto) antes de mostrarse. La IA nunca ejecuta.
