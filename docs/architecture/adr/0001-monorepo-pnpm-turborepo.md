# ADR-0001 — Monorepo con pnpm + Turborepo

- **Estado:** Propuesto · **Fecha:** 2026-12-25

## Contexto
Web/PWA ahora y app Expo después deben compartir dominio, validación y cliente API.

## Decisión
Monorepo pnpm workspaces + Turborepo. Paquetes `domain`, `life-sync`, `ai`, `validation`, `db`, `api-client`, `ui`, `i18n`, `config`. Límites de importación verificados en CI.

## Alternativas
- **Nx:** más funciones (generadores, grafo), más complejidad.
- **Repos separados:** versionado de paquetes compartidos costoso.
- **Un solo paquete Next.js:** rápido al inicio, pero mezcla dominio con framework e impide reutilizar en Expo.

## Consecuencias
+ Reutilización y tipos compartidos. − Configuración inicial algo mayor; disciplina en límites.
