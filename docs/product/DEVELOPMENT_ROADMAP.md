# DAYFLOW — Development Roadmap

> **Fase:** 01 · Orden de implementación, dependencias, prioridades y criterios de aceptación.
> Regla de oro: **una funcionalidad está terminada cuando funciona con datos reales del backend, con autorización, con pruebas y con sus límites documentados** — no cuando existe su pantalla.

## 1. Fases de trabajo (metodología)

| # | Fase | Entregable | Estado |
|---|---|---|---|
| 01 | Master Product Brief | 8 documentos en `docs/product/` | **En revisión** |
| 02 | CTO Architecture & Engineering | `docs/architecture/*`, ADRs, diagramas, costes | Pendiente de aprobación de 01 |
| 03 | Premium UI/UX & Design System | `docs/design/*`, tokens, componentes, prototipo navegable | — |
| 04 | Core Development | Hitos M1–M8 con backend real | — |
| 05 | AI Engineering | Orquestador, asistente, escaneo, recibos, voz | — |
| 06 | Security, QA & Performance | Auditoría, tests de aislamiento, carga, accesibilidad | — |
| 07 | Production Launch & Growth | Deploy, suscripciones sandbox, landing, beta | — |
| 08 | Operations & Reliability | Monitorización, runbooks, backups probados | — |
| 09 | Global Scale & Evolution | Estrategia, i18n, roadmap a largo plazo | — |

Cada fase termina con: revisión humana → pruebas → commit/tag estable (`phase-0N`) → siguiente fase.

## 2. Alcance del MVP

### 2.1 Dentro del MVP (beta cerrada)
"Cinco módulos excelentes + motor de coordinación":

| Bloque | Incluye |
|---|---|
| **Plataforma** | Auth, perfil, onboarding saltable, hogares, invitaciones, roles, perfiles de menores, privacidad (exportar/borrar), entitlements (solo FREE + flags de beta) |
| **Daily Planner** | Tareas, eventos, vistas día/semana, recordatorios in-app, solapamientos |
| **Smart Lists** | Todas las listas, compartir, asignar, tiempo real, categorización por reglas, añadir texto libre |
| **Meal Planner** | Perfiles alimentarios, recetas (curadas + propias), plan semanal manual, escalado, lista consolidada, filtro de alérgenos, coste estimado |
| **Inventory** | Inventario manual, ubicaciones, estados, caducidades conocidas, movimientos |
| **Budget (básico)** | Presupuesto mensual, gastos manuales, previsto vs. real |
| **LIFE SYNC determinista** | Outbox, reglas plan↔lista↔inventario, calendario↔conflictos, propuestas, auditoría, deshacer |
| **TODAY** | Panel con datos reales |

### 2.2 MVP+ (beta ampliada, tras validar el núcleo)
JUST TELL DAYFLOW (texto), SMART RECEIPTS, SCAN MY HOME, generación de menús con IA, push notifications.

### 2.3 Post-MVP (v1.1+)
Fitness Planner, voz, objetivos, ahorro, estadísticas avanzadas, apps nativas, pagos reales, búsqueda global avanzada.

### 2.4 Fuera de alcance
Conexión bancaria, pedidos a supermercados, información nutricional, integraciones con wearables/smart home.

## 3. Grafo de dependencias

```mermaid
flowchart TD
  F0[F0 Repo, CI, entornos, migraciones] --> M1[M1 Auth + Perfiles + Hogares + RLS]
  M1 --> M2[M2 Daily Planner]
  M1 --> M3[M3 Smart Lists]
  M1 --> M5[M5 Inventory]
  M1 --> M7[M7 Budget]
  M3 --> M4[M4 Meal Planner]
  M5 --> M4
  M2 --> M8[M8 LIFE SYNC determinista]
  M3 --> M8
  M4 --> M8
  M5 --> M8
  M7 --> M8
  M2 --> TD[TODAY]
  M8 --> TD
  M8 --> AI1[AI1 Orquestador + JUST TELL texto]
  M5 --> AI2[AI2 SCAN MY HOME]
  M7 --> AI3[AI3 SMART RECEIPTS]
  AI1 --> AI4[AI4 Planificación IA / LIFE SYNC asistido]
  M2 --> M6[M6 Fitness post-MVP]
```

## 4. Hitos y criterios de aceptación

### F0 — Fundación técnica
- Monorepo, TypeScript estricto, lint, formato, tests, CI (typecheck + lint + test + build), escaneo de secretos.
- Entornos dev y staging separados; `.env.example` sin secretos.
- **Aceptación:** CI verde en un PR vacío; migración inicial aplicada en local y staging.

### M1 — Plataforma
- Registro, login, logout, recuperación, verificación de email, rutas protegidas.
- Perfil (nombre, idioma, zona horaria), preferencias, consentimientos.
- Hogar: crear, invitar (token hash, caducidad, un uso), aceptar, expulsar, roles, abandonar, menores.
- RLS en todas las tablas + tests automatizados de los 10 escenarios de SECURITY_AND_PRIVACY §3.4 aplicables.
- Exportar y borrar cuenta (v1 funcional).
- **Aceptación:** dos usuarios en hogares distintos no pueden ver nada del otro (tests verdes); un ex-miembro pierde acceso inmediatamente.

### M2 — Daily Planner
- CRUD tareas (prioridad, fecha, categoría, asignación en hogar, recurrencia simple), eventos con tz, vistas día/semana, recordatorios in-app, detección de solapamientos.
- **Aceptación:** eventos correctos a través de un cambio de horario de verano (test); tareas compartidas visibles solo en el hogar.

### M3 — Smart Lists
- CRUD listas/items, tipos, categorías automáticas por reglas, cantidades/unidades, asignación, compartir, completar, archivar, tiempo real.
- **Aceptación:** dos dispositivos del mismo hogar ven los marcados en < 3 s [S]; un no miembro no puede suscribirse al canal.

### M4 — Meal Planner
- Perfiles alimentarios (con consentimiento), catálogo de alérgenos, recetas, plan semanal, escalado, consolidación con conversión de unidades, descuento de inventario confirmado, coste estimado, avisos.
- **Aceptación:** test de que ninguna receta con alérgeno declarado (contains o may_contain) aparece para un comensal alérgico; lista consolidada correcta en casos con unidades mixtas; avisos visibles.

### M5 — Inventory
- Ubicaciones, items con `data_status`, movimientos, caducidades conocidas, estados, interfaz preparada para `source=scan|receipt`.
- **Aceptación:** cambiar cantidades afecta a los faltantes del plan (vía M8).

### M7 — Budget básico
- Presupuestos personal/hogar, categorías, gastos manuales, resumen semanal/mensual, previsto vs. real.
- **Aceptación:** totales correctos (tests con decimales y moneda); previsto nunca sumado a real.

### M8 — LIFE SYNC determinista
- Outbox transaccional, despachador, reglas iniciales (PRODUCT_ARCHITECTURE §4.2), propuestas, ejecución idempotente, deshacer, anti-bucles, auditoría, feed en TODAY.
- **Aceptación:** cambiar una cena actualiza solo items de origen `meal_plan`; el mismo evento entregado dos veces no duplica efectos; editar un evento genera sugerencia de conflicto sin mover nada.

### TODAY
- Agenda, tareas, comidas, recordatorios de compra, sugerencias; estados vacíos útiles.
- **Aceptación:** sin datos hardcodeados; cuenta nueva muestra estados vacíos con CTA.

### AI1–AI4 (MVP+)
- Orquestador con proveedor real, herramientas, propuestas, cuotas, registro de coste; escaneo y recibos con revisión obligatoria; evaluaciones con datos sintéticos.
- **Aceptación:** las 5 pruebas del Mensaje 05 (sábado 6 personas, despensa, ticket, cambiar cena, gimnasio) funcionan contra backend real; tests de inyección pasan; costes registrados.

## 5. Prioridades (orden recomendado)
1. F0 → M1 (sin aislamiento verificado no se continúa).
2. M3 Smart Lists (valor inmediato, motor de invitaciones orgánicas).
3. M2 Daily Planner.
4. M5 Inventory → M4 Meal Planner.
5. M7 Budget básico.
6. M8 LIFE SYNC + TODAY.
7. Beta cerrada (20–50 personas) del núcleo **antes** de IA.
8. AI1 → AI3 → AI2 → AI4 (recibos antes que escaneo: verdad terreno más fácil de medir).
9. Fitness, voz, nativo.

## 6. Decisiones que requieren aprobación antes de programar

| # | Decisión | Recomendación |
|---|---|---|
| D1 | Plataforma inicial | PWA (Next.js) primero; Expo cuando haya retención. |
| D2 | Backend | Supabase (Postgres + Auth + Storage + RLS) — a confirmar en Fase 02 con alternativas. |
| D3 | Alcance del MVP | Núcleo de §2.1; IA en MVP+; Fitness post-MVP. |
| D4 | Menores | Solo perfiles gestionados sin cuenta en v1. |
| D5 | Compartir en FREE | Sí, un hogar con miembros limitados (cifra por validar). |
| D6 | Recetas | Base curada propia + recetas del usuario; IA opcional tras validador. Necesita decidir quién crea el catálogo inicial (~100–200 recetas [S]) y con qué datos de alérgenos. |
| D7 | Idioma | Castellano (es-ES) primero, i18n preparado desde el inicio. |
| D8 | Nivel A1 de LIFE SYNC | Auto-aplicar solo recálculos de listas generadas por el plan; todo lo demás con confirmación. |
| D9 | Región de datos | UE. |
| D10 | Responsable legal | Identificar al titular adulto/empresa que firmará DPAs, stores y pagos. |

## 7. Definición de "Done" (todas las fases de desarrollo)
- Código tipado y validado; sin `any`/`@ts-ignore` injustificados.
- Migración versionada y reversible si procede.
- RLS + test de autorización para cada tabla nueva.
- Tests unitarios de reglas de negocio; integración del flujo principal.
- Estados de carga/vacío/error.
- Documentación del módulo actualizada (`docs/development/*`).
- Sin datos simulados en rutas de producción.
