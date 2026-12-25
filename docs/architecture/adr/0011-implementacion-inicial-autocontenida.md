# ADR-0011 — Primera implementación autocontenida (desviaciones temporales de ADR-0001/0003/0005)

- **Estado:** Aceptado para la Fase 04 · **Fecha:** 2026-12-25

## Contexto
El usuario pidió la app funcionando hoy, sin cuentas de terceros configuradas (Supabase, Vercel, proveedor de IA) ni autorización para gastar dinero o crear servicios. La arquitectura de la Fase 02 asume Supabase + Vercel + worker con cola en Postgres.

## Decisión
1. **Una sola app Next.js (`apps/web`)** con `src/core` sin dependencias de framework (dominio, reglas, BD), en lugar del monorepo pnpm/turbo completo. La separación de carpetas permite extraer `packages/*` después sin reescribir.
2. **PGlite (Postgres en WASM) como BD local**, con migraciones SQL estándar en `db/migrations` portables a Supabase. `db/local/000_supabase_shim.sql` emula `auth.uid()` y el rol `authenticated`; **no se aplica en Supabase**.
3. **RLS real**: cada petición de usuario va en una transacción con `set local role authenticated` y `request.jwt.claim.sub`, igual que PostgREST. Las tablas tienen `FORCE ROW LEVEL SECURITY`. Los tests verifican el aislamiento con SQL directo.
4. **Auth propia mínima** (scrypt + sesión opaca hasheada en cookie HttpOnly + rate limit) en lugar de Supabase Auth. Sin verificación de email ni recuperación de contraseña (no hay proveedor de email).
5. **LIFE SYNC con despachador en línea** tras cada mutación (después del commit), con outbox, idempotencia y límite de profundidad idénticos a ADR-0006. El worker asíncrono queda para cuando exista infraestructura.
6. **IA desactivada por defecto**: solo se activa con `ANTHROPIC_API_KEY`. Sin clave, la UI dice «no configurado»; nunca hay respuestas simuladas.

## Consecuencias
+ `npm install && npm run dev` basta para usar la app; los tests corren en memoria sin servicios externos.
+ Las políticas RLS y funciones `SECURITY DEFINER` son las mismas que irán a Supabase.
− PGlite es monoproceso: **no apto para producción multiinstancia**. Migrar a Supabase/Postgres gestionado antes de usuarios reales.
− Auth propia sin email: aceptable solo para desarrollo/demo.
− El despachador en línea añade latencia a las mutaciones que disparan reglas (medida en local: decenas de ms).

## Plan de salida
Ver `docs/development/IMPLEMENTATION_STATUS.md §Siguientes pasos`.
