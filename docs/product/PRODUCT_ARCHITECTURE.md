# DAYFLOW — Product Architecture

> **Fase:** 01 · **Estado:** Propuesta para revisión. La arquitectura técnica detallada (stack definitivo, ADRs, costes) se cierra en la Fase 02.
> Etiquetas: **[C]** confirmado · **[R]** recomendado · **[S]** supuesto.

## 1. Principios

1. **Monolito modular, no microservicios.** Un backend, módulos con fronteras claras, una base de datos. [C]
2. **El servidor es la autoridad.** Toda regla de negocio y toda autorización se aplican en servidor/BD. [C]
3. **La IA propone, el dominio decide.** Los modelos generan propuestas estructuradas; servicios deterministas las validan, autorizan y ejecutan. [C]
4. **Eventos para coordinar, no para acoplar.** Los módulos no se llaman entre sí para efectos secundarios; publican eventos que LIFE SYNC consume. [R]
5. **Datos con procedencia.** Cada dato relevante sabe si es `confirmado`, `estimado` o `desconocido`, y de dónde viene (`manual`, `scan`, `receipt`, `ai`, `rule`). [R]
6. **Ámbito explícito.** Cada recurso es `personal` (de un usuario) o `household` (de un hogar). [C]

## 2. Vista general

```mermaid
flowchart TB
  subgraph Clientes
    PWA[Web/PWA mobile-first<br/>Next.js]
    NAT["Apps nativas<br/>(futuro, Expo)"]
  end

  subgraph Backend["Backend (monolito modular)"]
    API[API layer<br/>auth · validación · rate limit]
    subgraph Dominio
      DP[Daily Planner]
      MP[Meal Planner]
      SL[Smart Lists]
      INV[Inventory / Scan My Home]
      RC[Smart Receipts]
      FIT[Fitness]
      BUD[Budget]
      HH[Home & Family]
      ENT[Entitlements]
    end
    LS[LIFE SYNC ENGINE<br/>eventos · reglas · propuestas]
    AI[AI Orchestrator<br/>gateway · tools · validación]
    JOBS[Jobs asíncronos<br/>visión · recibos · notificaciones]
    AUD[Audit log]
  end

  subgraph Datos
    PG[(PostgreSQL + RLS)]
    ST[(Object storage privado)]
  end

  subgraph Externos
    LLM[Proveedores LLM / visión]
    STT[Speech-to-text]
    PUSH[Push / email]
    PAY["Pagos (Fase 07)"]
  end

  PWA --> API
  NAT -.-> API
  API --> Dominio
  API --> AI
  Dominio -- eventos --> LS
  LS -- propuestas --> Dominio
  AI -- tools autorizadas --> Dominio
  AI --> LLM
  AI --> STT
  JOBS --> AI
  JOBS --> PUSH
  Dominio --> PG
  Dominio --> ST
  LS --> AUD
  AI --> AUD
  ENT --> PAY
```

## 3. Responsabilidades por módulo

| Módulo | Es dueño de | Publica eventos | Consume (vía LIFE SYNC) | No hace |
|---|---|---|---|---|
| **Identity & Household** | perfiles, hogares, membresías, invitaciones, roles, preferencias, consentimientos | `MemberJoined`, `MemberRemoved`, `HouseholdProfileChanged` | — | No decide permisos de otros módulos fuera de la política común |
| **Daily Planner** | tareas, eventos, recordatorios, bloques fijos, objetivos | `TaskCreated/Updated/Completed`, `CalendarEventCreated/Updated/Deleted` | `WorkoutScheduled`, `MealPlanUpdated` (para huecos de cocina) | No mueve eventos sin propuesta aceptada |
| **Meal Planner** | perfiles alimentarios, recetas, planes, items de plan | `MealPlanCreated/Updated/Confirmed`, `RecipeChanged` | `InventoryItemUpdated`, `BudgetUpdated`, `CalendarEventUpdated` | No escribe en listas directamente |
| **Smart Lists** | listas, items, categorías | `ShoppingListCreated`, `ShoppingItemCompleted`, `ShoppingListUpdated` | `MealPlanConfirmed` (requisitos), `InventoryItemUpdated` | No borra items añadidos manualmente por reglas automáticas |
| **Inventory (Scan My Home)** | ubicaciones, items, movimientos, escaneos | `InventoryItemUpdated`, `ScanConfirmed` | `ReceiptConfirmed` (propuesta de altas), `ShoppingItemCompleted` (propuesta) | No acepta resultados de visión sin confirmación |
| **Smart Receipts** | recibos, líneas, extracciones | `ReceiptExtracted`, `ReceiptConfirmed` | — | No registra gastos antes de confirmar |
| **Budget** | presupuestos, categorías, transacciones | `ExpenseRecorded`, `BudgetUpdated`, `BudgetThresholdReached` | `ReceiptConfirmed`, `MealPlanConfirmed` (gasto previsto) | No mezcla previsto con real |
| **Fitness** | ejercicios, rutinas, sesiones, series | `WorkoutScheduled`, `WorkoutCompleted` | `CalendarEventUpdated` | No da consejo médico |
| **Entitlements** | planes, suscripciones, cuotas, uso | `EntitlementChanged` | eventos de pago (Fase 07) | No confía en estado del cliente |
| **LIFE SYNC ENGINE** | reglas, propuestas, ejecuciones, idempotencia | `SuggestionCreated`, `ProposalExecuted` | todos los anteriores | No escribe en tablas de otros módulos: llama a sus servicios |
| **AI Orchestrator** | conversaciones, prompts, registro de herramientas, uso IA | `AIProposalCreated` | — | No accede a la BD directamente; solo vía herramientas |

## 4. LIFE SYNC ENGINE — modelo conceptual

```mermaid
sequenceDiagram
  participant U as Usuario
  participant M as Módulo origen
  participant O as Outbox (misma transacción)
  participant LS as LIFE SYNC
  participant R as Reglas
  participant T as Módulo destino
  U->>M: cambia algo (p. ej. sustituye cena)
  M->>M: escribe cambio
  M->>O: registra evento MealPlanUpdated
  O-->>LS: entrega (al menos una vez)
  LS->>LS: dedupe por event_id (idempotencia)
  LS->>R: evalúa reglas suscritas
  R-->>LS: Propuesta: +200g queso, −1 pack nata, coste +3,10 € (est.)
  alt cambio de bajo riesgo y auto-aplicable
    LS->>T: ejecuta vía servicio del módulo
  else requiere confirmación
    LS-->>U: sugerencia en TODAY / notificación
    U->>LS: acepta (total o parcial)
    LS->>T: ejecuta
  end
  LS->>LS: audit + ejecución registrada (undo token)
```

### 4.1 Niveles de autonomía [R]

| Nivel | Ejemplo | Comportamiento |
|---|---|---|
| **A0 Lectura** | Resumen del día, "¿qué tengo en la nevera?" | Ejecuta sin confirmar. |
| **A1 Reversible, solo afecta al usuario, sin borrar** | Recalcular cantidades de una lista **generada por el plan** del propio usuario | Auto-aplica, notifica, permite deshacer. Configurable (on/off). |
| **A2 Modifica datos propios relevantes o compartidos** | Mover una tarea, actualizar inventario del hogar, cambiar el menú | Propuesta + confirmación. |
| **A3 Consecuente** | Eliminar, registrar gasto, cualquier dinero, cambios de roles | Confirmación explícita con resumen; nunca desde IA sin paso humano. |

### 4.2 Reglas iniciales (deterministas)
- `MealPlanConfirmed/Updated` → recalcular requisitos − inventario confirmado → diff de lista (solo items con `origin = meal_plan`; los manuales se preservan).
- `ReceiptConfirmed` → `ExpenseRecorded` + propuesta de altas de inventario.
- `CalendarEventCreated/Updated` → detectar solapamiento con eventos, entrenos y comidas planificadas con tiempo de cocina → sugerencia.
- `InventoryItemUpdated` → recalcular faltantes del plan activo.
- `BudgetUpdated` (alimentación) → si plan estimado > presupuesto → sugerencia "ajustar menú".

### 4.3 Anti-bucles
Cada efecto lleva `causation_id` = evento origen; una regla no reacciona a eventos cuya cadena de causalidad ya la contiene, y hay profundidad máxima (p. ej. 3).

## 5. Capa de IA (vista de producto; detalle en AI_SYSTEM_DESIGN.md)

Cuatro capacidades, un orquestador:
1. **JUST TELL DAYFLOW** — NL → intención → herramientas de lectura → propuesta → confirmación → ejecución.
2. **SCAN MY HOME** — imagen → detecciones con confianza → revisión → `ScanConfirmed`.
3. **SMART RECEIPTS** — imagen → extracción estructurada → validación aritmética → revisión → `ReceiptConfirmed`.
4. **LIFE SYNC (asistido)** — la IA solo redacta/razona sugerencias complejas (p. ej. replanificar semana); las reglas deterministas siguen siendo dueñas de la ejecución.

## 6. Decisión de plataforma cliente

| Opción | Pros | Contras |
|---|---|---|
| **A. PWA primero (Next.js)** | Un código, despliegue instantáneo, sin revisión de stores, web comercial en el mismo stack, coste bajo. Cámara vía `<input capture>`/getUserMedia funciona en iOS/Android. | Push en iOS solo para PWA instalada (iOS 16.4+); sin presencia en stores; experiencia de cámara menos pulida; offline limitado. |
| **B. Nativo primero (Expo)** | Mejor cámara, push fiable, presencia en stores. | Revisión de stores, IAP obligatorio para suscripciones digitales en iOS, más superficie de pruebas, web comercial aparte. |
| **C. Ambos desde el inicio** | Cobertura total. | Duplica esfuerzo de UI y QA con un equipo pequeño. |

**[R] Opción A (PWA) para MVP y beta**, con lógica de dominio, validación (Zod) y cliente API en paquetes compartidos para que una app Expo (Fase 07) los reutilice. Decisión final en Fase 02.

## 7. Stack candidato (a confirmar en Fase 02)

| Capa | Candidato | Motivo principal |
|---|---|---|
| Lenguaje | TypeScript estricto | Tipos compartidos cliente/servidor |
| Web/PWA | Next.js (App Router) | SSR para web comercial + app en un mismo proyecto |
| BD | PostgreSQL (Supabase) | Relacional, RLS nativo, Auth y Storage integrados |
| Auth | Supabase Auth | Email/contraseña, magic link, OAuth; JWT compatibles con RLS |
| Storage | Supabase Storage (buckets privados) | URLs firmadas, políticas ligadas a RLS |
| Jobs | Cola en Postgres (p. ej. pgmq/pg-boss) o servicio gestionado | Evitar infraestructura extra al inicio |
| IA | Capa propia sobre SDKs de proveedores (Anthropic, OpenAI) | Intercambiable; enrutado por tarea |
| Validación | Zod | Esquemas compartidos, también para salidas de IA |
| Monorepo | pnpm + Turborepo | Paquetes `domain`, `validation`, `api-client` reutilizables |

> Ninguna capacidad concreta de API externa se da por hecha aquí; la Fase 02 la verificará con la documentación oficial.

## 8. Contradicciones y tensiones detectadas en el brief

| # | Tensión | Propuesta |
|---|---|---|
| 1 | "Mobile-first" + "evaluar PWA" vs. fases posteriores que piden builds iOS/Android y Expo. | PWA en MVP; nativo cuando la retención lo justifique. |
| 2 | FAMILY incluye "espacios familiares", pero compartir listas es lo que más engancha (crecimiento orgánico). | Compartir básico (1 hogar, pocos miembros) en FREE; FAMILY amplía miembros y funciones avanzadas. Validar. |
| 3 | Brief pide 9 módulos; la propia guía dice "mejor 5 excelentes que 15 a medias". | MVP de 5 módulos núcleo + LIFE SYNC determinista (ver roadmap). |
| 4 | Fase 03 pide prototipo con mocks; Fase 04 prohíbe datos falsos en flujos. | Mocks solo en Storybook/ruta `/prototype`, nunca en el árbol de producción. |
| 5 | Datos de menores (perfiles de niños) vs. minimización. | Perfiles de menor sin cuenta, mínimos campos (nombre/alias, rango de edad, restricciones alimentarias). |
| 6 | Se mencionan "Fase 06 Lanzamiento" (Mensaje 01) y "Mensaje 07 Lanzamiento" en otros textos. | Se adopta la numeración de 9 fases del roadmap maestro. |
