# DAYFLOW — Project Structure

> **Fase:** 02 · Estructura objetivo del monorepo. Se crea en el hito F0 (Fase 04); en esta fase solo existe la documentación.

## 1. Árbol

```
DAYFLOW/
├── apps/
│   ├── web/                    # Next.js App Router: PWA + web comercial
│   │   ├── app/
│   │   │   ├── (marketing)/    # landing, pricing, legal (Fase 07)
│   │   │   ├── (auth)/         # login, registro, recuperación
│   │   │   ├── (app)/          # today, plan, lists, home, profile
│   │   │   └── api/v1/         # route handlers REST
│   │   ├── components/         # componentes específicos de la app
│   │   ├── lib/                # supabase server/client, request context
│   │   └── public/             # manifest, iconos, service worker
│   └── worker/                 # proceso Node: consumidor de cola
├── packages/
│   ├── domain/                 # servicios de negocio por módulo (sin React, sin Next)
│   │   └── src/{identity,households,planner,lists,meals,inventory,receipts,budget,fitness,entitlements}/
│   ├── life-sync/              # eventos, outbox, reglas, propuestas, ejecución, undo
│   ├── ai/                     # gateway, adapters, router, prompts, tools, validators, usage
│   ├── validation/             # esquemas Zod compartidos (API, formularios, IA)
│   ├── db/                     # tipos generados de Supabase, helpers de consultas
│   ├── api-client/             # cliente tipado de /api/v1 (web y futura app)
│   ├── ui/                     # design system (Fase 03)
│   ├── i18n/                   # mensajes es-ES / en
│   └── config/                 # tsconfig, eslint, prettier, tailwind preset
├── supabase/
│   ├── migrations/             # SQL versionado (tablas, RLS, funciones)
│   ├── seed/                   # datos sintéticos (nunca reales)
│   ├── tests/                  # pgTAP: RLS y funciones
│   └── config.toml
├── docs/
│   ├── product/  architecture/  design/  development/  ai/  security/  qa/  launch/  operations/
├── tests/
│   ├── e2e/                    # Playwright (journeys A–E)
│   └── fixtures/               # imágenes y tickets sintéticos
├── scripts/                    # utilidades (generar tipos, seeds, checks)
├── .github/workflows/          # CI
├── .env.example                # nombres de variables, sin valores
├── pnpm-workspace.yaml  turbo.json  package.json
```

## 2. Responsabilidades y límites de importación

```mermaid
flowchart BT
  config
  validation --> config
  db --> config
  i18n --> config
  domain --> validation
  domain --> db
  lifesync[life-sync] --> domain
  ai --> domain
  ai --> validation
  apiclient[api-client] --> validation
  ui --> config
  web[apps/web] --> domain & lifesync & ai & apiclient & ui & i18n
  worker[apps/worker] --> domain & lifesync & ai
```

Reglas (aplicadas con `eslint-plugin-boundaries` o `dependency-cruiser` en CI):
1. `packages/*` **nunca** importan de `apps/*`.
2. `domain` no importa `ai` ni `life-sync` (evita ciclos). Los módulos de dominio publican eventos a través de una interfaz `EventPublisher` inyectada; `life-sync` la implementa.
3. Dentro de `domain`, un módulo no importa los internos de otro: solo su `index.ts` público.
4. `ui` no conoce el dominio (recibe datos por props).
5. `ai` solo accede a datos mediante servicios de `domain` (tools), nunca con SQL directo.
6. Ningún paquete usado por el cliente importa la service role key ni el SDK de IA (marcadores `server-only`).

## 3. Convenciones

| Elemento | Convención |
|---|---|
| Archivos | `kebab-case.ts`; componentes React `PascalCase.tsx` |
| Tablas/columnas SQL | `snake_case`, plural para tablas |
| Tipos TS | `PascalCase`; esquemas Zod `fooSchema` + `type Foo = z.infer<…>` |
| Eventos | `PascalCase` en pasado: `MealPlanUpdated` |
| Endpoints | `/api/v1/<recurso-plural>` en kebab-case |
| Migraciones | `YYYYMMDDHHMMSS_descripcion.sql` |
| Ramas | `feat/…`, `fix/…`, `docs/…`; PR obligatorio a `main` |
| Commits | Conventional Commits |

## 4. Configuración de entorno

`.env.example` (solo nombres):
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=        # pública por diseño; RLS protege los datos
SUPABASE_SERVICE_ROLE_KEY=            # SOLO servidor/worker
ANTHROPIC_API_KEY=                    # SOLO servidor/worker
AI_DAILY_SPEND_CAP_USD=
SENTRY_DSN=
NEXT_PUBLIC_POSTHOG_KEY=
EMAIL_API_KEY=
WEB_PUSH_VAPID_PUBLIC_KEY=
WEB_PUSH_VAPID_PRIVATE_KEY=           # SOLO servidor
```
Las variables se validan al arrancar con un esquema Zod (`packages/config/env.ts`); el proceso falla si falta una obligatoria. Las privadas se cargan desde el gestor de secretos de Vercel/Fly, nunca desde el repo.

## 5. Estrategia de tests por paquete

| Paquete | Tipo | Herramienta |
|---|---|---|
| `domain`, `life-sync` | unit + integración contra Supabase local | Vitest |
| `ai` | unit con proveedor *fake*; evaluaciones con proveedor real (manual/nightly, con tope de gasto) | Vitest + scripts |
| `supabase` | RLS y funciones | pgTAP |
| `apps/web` | componentes + E2E | Vitest + Playwright |
| Todos | typecheck + lint + boundaries | tsc, ESLint |

## 6. Gestión de dependencias
- `pnpm` con lockfile comprometido; `engines` fija versión de Node LTS.
- Renovate/Dependabot semanal; actualizaciones mayores manuales.
- `pnpm audit` en CI (no bloqueante para avisos bajos, bloqueante para críticos con fix disponible).
- Política: no añadir dependencias sin justificar en el PR.
