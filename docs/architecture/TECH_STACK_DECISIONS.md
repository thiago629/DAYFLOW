# DAYFLOW — Tech Stack Decisions

> **Fase:** 02 · Cada elección compara alternativas. "Verificado" = comprobado en documentación oficial en la fecha indicada; el resto son valoraciones del equipo que deben revalidarse al implementar.

## 1. Tabla de decisiones

| Área | Elección | Alternativas consideradas | Motivo | ADR |
|---|---|---|---|---|
| Lenguaje | **TypeScript (strict)** | — | Tipos compartidos de punta a punta; ecosistema de Next/Expo/Supabase. | — |
| Repo | **Monorepo pnpm + Turborepo** | Nx; repos separados; un solo paquete | Paquetes compartidos con web y futura app móvil; Turborepo es ligero y cachea tareas. Nx es más potente pero más pesado para un equipo pequeño. | ADR-0001 |
| Cliente | **Next.js (App Router) como PWA** | Expo primero; ambos a la vez; SvelteKit/Remix | Un código para app + web comercial, despliegue inmediato, sin revisión de stores. Expo después reutilizando `packages/*`. | ADR-0002 |
| Estilos | **Tailwind CSS + tokens en CSS variables** | CSS Modules; styled-components; Tamagui | Tokens centralizados, compatible con dark mode semántico; Tamagui sólo si se quiere compartir UI con nativo (no es objetivo). Se confirma en Fase 03. | Fase 03 |
| Componentes accesibles | **Radix UI primitives** (headless) | MUI; Chakra; shadcn copiado | Accesibilidad sin imponer estética; la identidad visual es propia. A confirmar en Fase 03. | Fase 03 |
| Validación | **Zod** | Valibot; io-ts; TypeBox | Estándar de facto, inferencia de tipos, usable para salidas de IA. | — |
| Datos en cliente | **TanStack Query** | SWR; Redux Toolkit Query | Caché, reintentos, actualizaciones optimistas e invalidación tras realtime. | — |
| BaaS / BD | **Supabase (Postgres 15+, Auth, Storage, Realtime)** | Firebase; Neon + Clerk + S3; backend propio en Fly | Postgres relacional + RLS nativo + auth + storage con políticas en un solo proveedor, región UE disponible. Firebase no es relacional y su modelo de reglas encaja peor con hogares; la opción "piezas sueltas" multiplica integración. | ADR-0003 |
| Acceso a BD | **supabase-js con JWT del usuario + SQL tipado (tipos generados)**; Drizzle solo para scripts/worker si aporta | Prisma; Kysely; Drizzle en todo | Mantener RLS activo en rutas de usuario exige pasar el JWT; supabase-js lo hace de serie. Prisma no respeta RLS sin trucos. | ADR-0003 |
| Migraciones | **SQL plano con Supabase CLI** (`supabase/migrations`) | ORM migrations | RLS, funciones y triggers se expresan mejor en SQL; revisables en PR. | — |
| Cola / jobs | **pgmq o pg-boss sobre el mismo Postgres + worker Node** | Inngest; Trigger.dev; QStash; BullMQ+Redis | Sin infraestructura extra; transaccional con el outbox. Si el volumen crece, migrar a un servicio gestionado. | ADR-0005 |
| Hosting web | **Vercel** (región UE para funciones) | Netlify; Cloudflare; Fly | Integración nativa con Next.js; previews por PR. | ADR-0004 |
| Hosting worker | **Fly.io o Railway en UE** (contenedor Node siempre activo) | Funciones serverless; Supabase Edge Functions | Los jobs de visión pueden tardar decenas de segundos; un proceso persistente simplifica reintentos y concurrencia. Edge Functions válidas para tareas cortas. | ADR-0005 |
| IA | **Capa propia `packages/ai` sobre SDK oficial de Anthropic; segundo proveedor detrás de la misma interfaz** | Vercel AI SDK; LangChain | Control total sobre validación, tools y auditoría; dependencia mínima. Vercel AI SDK es una alternativa razonable como adaptador. | ADR-0007 |
| Observabilidad | **Sentry** (errores + trazas) + logs estructurados (pino) | Datadog; New Relic; Highlight | Plan gratuito/asequible, SDK para Next y Node, scrubbing de PII configurable. | ADR-0008 |
| Analítica de producto | **PostHog (instancia UE) con autocaptura desactivada** | Plausible (solo web); Amplitude; Mixpanel | Eventos de producto + funnels + feature flags; región UE. Eventos explícitos sin contenido sensible. A confirmar en Fase 07. | ADR-0008 |
| Email transaccional | **Resend** o **Postmark** | SES; SendGrid | API sencilla; DPA disponible (verificar). Auth de Supabase puede usar SMTP propio. | — |
| Tests | **Vitest** (unit/integración), **Playwright** (E2E), **pgTAP** o tests SQL vía Supabase CLI (RLS) | Jest; Cypress | Rápidos, TypeScript nativo; pgTAP para probar políticas en la BD. | — |
| Fechas | **date-fns + date-fns-tz** (o Temporal polyfill) | Moment; Luxon; Day.js | Inmutables y con soporte de zonas IANA; RRULE con `rrule`. | — |
| i18n | **next-intl** | i18next; Lingui | Integración con App Router y Server Components. | ADR-0010 |
| CI/CD | **GitHub Actions** + previews de Vercel | — | El repo ya está en GitHub. | — |

## 2. Modelo de IA por tarea (borrador, a validar con evaluaciones en Fase 05)

Precios verificados en `platform.claude.com/docs/en/about-claude/pricing` el **2026-12-25** (USD por millón de tokens, entrada / salida):

| Modelo | Entrada | Salida | Uso previsto en DAYFLOW |
|---|---|---|---|
| Claude Haiku 5.5 (prompts ≤100k) | $0.10 | $0.50 | Clasificación de intención, categorización de items, normalización de nombres. |
| Claude Sonnet 5.6 | $2 | $10 | Asistente conversacional con tools, extracción de recibos, detección en fotos (candidato). |
| Claude Opus 5.6 | $4 | $20 | Planificación semanal compleja; solo si las evaluaciones muestran mejora clara. |

Notas verificadas en la misma fecha:
- **Visión:** formatos JPEG, PNG, GIF, WebP; coste ≈ `⌈ancho/28⌉ × ⌈alto/28⌉` tokens visuales; en modelos 4.7+ se reescala a un máximo de 2.576 px de lado largo / 4.784 tokens. Una foto de 1.000×1.000 px ≈ 1.296 tokens.
- **Prompt caching** reduce el coste del prompt de sistema y del catálogo de tools repetidos.
- **Batch API** con 50 % de descuento para trabajos no urgentes (p. ej. reprocesos, evaluaciones).
- **Residencia:** `inference_geo` admite `global` (por defecto) y `us` (×1,1); no se documenta opción UE en la API directa.
- Anthropic declara que no entrena con imágenes subidas por API (FAQ de visión); revisar política de retención vigente antes de producción.

**Segundo proveedor (OpenAI u otro):** no se han verificado precios ni capacidades en esta fase; se evaluará en Fase 05 solo como respaldo o para STT.

**Speech-to-text:** no verificado; candidatos a evaluar en Fase 05 (incluida transcripción en el navegador con Web Speech API como opción sin coste, con limitaciones de privacidad y soporte).

## 3. Qué NO se adopta (y por qué)
- **Microservicios / Kubernetes:** complejidad injustificada para el tamaño actual.
- **GraphQL:** REST tipado es suficiente; menos superficie de seguridad.
- **Redis** al inicio: la cola y la caché caben en Postgres hasta que las métricas digan lo contrario.
- **LangChain / agentes autónomos:** opacos y difíciles de auditar; el flujo de propuestas exige control explícito.
- **Conexión bancaria:** fuera de alcance v1.
