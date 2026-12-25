# DAYFLOW — System Architecture

> **Fase:** 02 · **Estado:** Propuesta para revisión · **Fecha:** 2026-12-25
> **Base:** documentos de Fase 01 en `docs/product/`. Las decisiones D1–D10 de la Fase 01 no fueron respondidas explícitamente; esta fase **adopta las recomendaciones como decisiones provisionales** (ver §7) y las marca para revisión.

## 1. Resumen ejecutivo

DAYFLOW se construye como **monolito modular en TypeScript** desplegado como una aplicación **Next.js (PWA)** sobre **Supabase** (PostgreSQL + Auth + Storage + Realtime) en región UE. La lógica de dominio vive en paquetes compartidos, independientes del framework web, para que una futura app **Expo** los reutilice. Los trabajos lentos (visión, recibos, planificación IA, notificaciones) corren en **workers** que consumen una **cola en Postgres**. La IA queda detrás de un **AI Gateway** propio con proveedores intercambiables. **LIFE SYNC ENGINE** es un módulo de dominio basado en **outbox transaccional + reglas deterministas + propuestas**.

## 2. Diagrama general

```mermaid
flowchart TB
  subgraph Client["Cliente"]
    PWA["PWA Next.js<br/>React · Service Worker"]
    EXPO["App Expo<br/>(Fase 07, reutiliza packages)"]
  end

  subgraph Vercel["Vercel (región UE)"]
    RSC["Server Components / Route Handlers<br/>/api/v1/*"]
    MW["Middleware<br/>sesión · headers · rate limit"]
    CRON["Vercel Cron<br/>dispara tareas programadas"]
  end

  subgraph Core["packages/ (lógica compartida)"]
    DOM["domain<br/>servicios por módulo"]
    SYNC["life-sync<br/>outbox · reglas · propuestas"]
    AIL["ai<br/>gateway · router · tools"]
    VAL["validation (Zod)"]
  end

  subgraph Worker["Worker (Fly.io/Railway UE o Supabase Edge)"]
    JOBS["Consumidor de cola<br/>scan · receipt · plan · notify · export"]
  end

  subgraph Supabase["Supabase (UE)"]
    AUTH["Auth"]
    PG[("PostgreSQL<br/>RLS · pgmq/pg-boss")]
    RT["Realtime"]
    STO[("Storage privado")]
  end

  subgraph Ext["Externos"]
    LLM["Anthropic API<br/>(+ alternativo)"]
    STT["Speech-to-text<br/>(Fase 05)"]
    PUSH["Web Push / Email"]
    OBS["Sentry · analítica"]
  end

  PWA --> MW --> RSC
  EXPO -.-> RSC
  RSC --> DOM
  RSC --> AIL
  DOM --> SYNC
  DOM --> PG
  SYNC --> PG
  AIL --> LLM
  JOBS --> PG
  JOBS --> AIL
  JOBS --> STO
  JOBS --> PUSH
  CRON --> RSC
  PWA <-->|suscripciones| RT
  PWA -->|login| AUTH
  PWA -->|upload firmado| STO
  RSC --> OBS
  JOBS --> OBS
```

## 3. Capas y responsabilidades

| Capa | Contenido | Regla |
|---|---|---|
| **Presentación** (`apps/web`) | Rutas, componentes, formularios, estado de UI, service worker | Sin reglas de negocio; llama a la API o a server actions que delegan en `domain`. |
| **API** (`apps/web/app/api/v1`) | Route handlers REST, autenticación, validación de entrada, rate limit, mapeo de errores | Delgada: valida → llama a servicio → serializa. |
| **Dominio** (`packages/domain`) | Servicios por módulo, reglas de negocio, autorización de aplicación | Puro TypeScript; recibe un `RequestContext` (usuario, hogares, rol) y un cliente de BD. |
| **Coordinación** (`packages/life-sync`) | Eventos, outbox, reglas, propuestas, ejecución, undo | Nunca escribe tablas de otro módulo: usa sus servicios. |
| **IA** (`packages/ai`) | Gateway, router, prompts, tools, validación de salida, uso/coste | Las tools llaman a `domain` con el contexto del usuario. |
| **Datos** (`supabase/`) | Migraciones SQL, RLS, funciones, seeds | RLS es la última barrera, no la única. |
| **Workers** (`apps/worker`) | Consumo de cola, reintentos, timeouts | Reutiliza `domain`, `ai` y `life-sync`. |

## 4. Defensa en profundidad de la autorización

```mermaid
flowchart LR
  R[Petición] --> A1{"1. Middleware<br/>¿sesión válida?"}
  A1 -->|no| X1[401]
  A1 --> A2{"2. Validación Zod<br/>¿entrada válida?"}
  A2 -->|no| X2[400]
  A2 --> A3{"3. Servicio de dominio<br/>¿rol/ámbito permite la acción?"}
  A3 -->|no| X3[403/404]
  A3 --> A4{"4. RLS en Postgres<br/>(cliente con JWT del usuario)"}
  A4 -->|no| X4[0 filas → 404]
  A4 --> OK[OK + audit]
```

- El backend usa **el JWT del usuario** contra Supabase para operaciones normales → RLS siempre activo.
- La **service role key** solo se usa en: workers, funciones de sistema (outbox dispatcher, exportación, borrado de cuenta) y webhooks; nunca en rutas que actúan "como el usuario" sin re-verificar permisos.

## 5. Flujo de autenticación y autorización de hogar

```mermaid
sequenceDiagram
  participant U as Usuario
  participant W as PWA
  participant A as Supabase Auth
  participant API as /api/v1
  participant DB as Postgres (RLS)
  U->>W: email + contraseña / magic link
  W->>A: signIn
  A-->>W: access JWT (corto) + refresh (cookie HttpOnly vía @supabase/ssr)
  W->>API: GET /households/{id}/lists (cookie)
  API->>API: valida sesión, construye RequestContext
  API->>DB: SELECT ... (JWT del usuario)
  DB->>DB: RLS: household_id ∈ active_household_ids(auth.uid())
  DB-->>API: filas autorizadas
  API-->>W: 200 JSON
  Note over DB: Si el usuario fue expulsado,<br/>active_household_ids ya no lo incluye → 0 filas
```

Aceptar invitación (operación privilegiada) se hace con función `SECURITY DEFINER` `accept_invitation(token)` que: hashea el token, verifica caducidad/uso/revocación, crea la membresía y marca la invitación como usada en **una transacción**.

## 6. Entornos

| Entorno | Hosting web | Supabase | Datos | IA |
|---|---|---|---|---|
| **local** | `next dev` | Supabase CLI (Docker) | seeds sintéticos | proveedor *fake* determinista o clave de desarrollo con tope |
| **staging** | Vercel preview/staging | proyecto Supabase separado (UE) | sintéticos | clave separada con tope de gasto |
| **production** | Vercel production | proyecto Supabase separado (UE), plan de pago con backups | reales | clave de producción, límites por plan |

Nunca se comparten credenciales entre entornos.

## 7. Decisiones provisionales adoptadas (pendientes de confirmación)

| # | Decisión | Adoptado | ADR |
|---|---|---|---|
| D1 | Plataforma | PWA primero; Expo en Fase 07 | ADR-0002 |
| D2 | Backend | Supabase | ADR-0003 |
| D3 | Alcance MVP | Núcleo de 5 módulos + LIFE SYNC; IA en MVP+; Fitness post-MVP | (Fase 01) |
| D4 | Menores | Perfiles gestionados sin cuenta | (Fase 01) |
| D5 | Compartir en FREE | Sí, 1 hogar con límite de miembros | ADR-0009 |
| D7 | Idioma | es-ES primero, i18n desde el inicio | ADR-0010 |
| D8 | Autonomía A1 | Solo recálculo de items `origin=meal_plan` | ADR-0006 |
| D9 | Región de datos | UE para BD/Storage/hosting; IA ver ADR-0007 | ADR-0007 |
| D6, D10 | Catálogo de recetas y responsable legal | **Siguen abiertas** — requieren decisión humana | — |

## 8. Contradicciones detectadas entre producto y arquitectura

| # | Contradicción | Resolución propuesta |
|---|---|---|
| 1 | El PRD admite **HEIC** para fotos, pero la API de visión de Anthropic solo acepta JPEG, PNG, GIF y WebP (verificado en docs oficiales, 2026-12-25). | El cliente convierte HEIC→JPEG antes de subir; el servidor rechaza HEIC si llega. |
| 2 | D9 "datos en UE" vs. IA: la API directa de Anthropic ofrece `inference_geo` `global` (por defecto) o `us`; no figura opción UE en la documentación consultada. | ADR-0007: evaluar Claude vía Bedrock/Vertex con endpoints regionales UE (+10 % según docs) frente a API directa con DPA y transferencias internacionales; decisión legal antes de Fase 05. |
| 3 | Supabase Realtime + RLS: hay que verificar que un ex-miembro deja de recibir cambios en canales ya abiertos. | Test obligatorio en M3; si no se cumple, canales con autorización por token renovado y desconexión forzada al expulsar. |
| 4 | "Push notifications" (PRD) en iOS solo funcionan en PWA instalada. | Email + in-app como canales base; push como mejora; nativo resuelve en Fase 07. |
| 5 | Vercel Cron no es una cola: no sirve para trabajos largos con reintentos. | Cola en Postgres + worker de larga duración (ADR-0005). |
