# ADR-0003 — Supabase (Postgres + Auth + Storage + Realtime) en región UE

- **Estado:** Propuesto (D2 provisional) · **Fecha:** 2026-12-25

## Contexto
Datos relacionales con aislamiento estricto por hogar; equipo pequeño.

## Decisión
Supabase en región UE. Acceso de usuario siempre con su JWT (RLS activo). Service role solo en worker y funciones de sistema. Migraciones SQL con Supabase CLI; tests de RLS con pgTAP.

## Alternativas
- **Firebase:** NoSQL, reglas menos expresivas para hogares/roles.
- **Neon + Clerk + S3 + API propia:** más piezas e integración; RLS manual.
- **Postgres autogestionado:** carga operativa.

## Consecuencias
+ RLS nativo, auth y storage integrados, Postgres estándar (portable). − Dependencia de proveedor en Auth/Storage/Realtime; límites del plan a vigilar. Precios por verificar.
