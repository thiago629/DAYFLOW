# DAYFLOW — app web

Next.js 16 (App Router) + Postgres (PGlite en local) con seguridad por fila real.

```bash
npm install
npm run dev     # http://localhost:3000
npm test
```

## Estructura

```
db/local/        shim de Supabase (solo local)
db/migrations/   esquema, RLS, catálogo (portables a Supabase)
src/core/        dominio sin framework: auth, módulos, LIFE SYNC, IA
src/server/      sesión, acciones de servidor, acceso a BD
src/app/         pantallas (Hoy, Plan, Listas, Casa, Perfil)
tests/           tests de dominio y aislamiento
```

Toda lectura/escritura de usuario pasa por `db.asUser(userId, …)`, que activa el rol `authenticated` y la RLS. `asSystem` solo se usa para auth interna.

Variables: ver `.env.example`. Sin `ANTHROPIC_API_KEY` la IA aparece como «no configurado».

Estado detallado: [`docs/development/IMPLEMENTATION_STATUS.md`](../../docs/development/IMPLEMENTATION_STATUS.md).
