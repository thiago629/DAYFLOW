# ADR-0009 — Entitlements en servidor y compartir básico en FREE

- **Estado:** Propuesto (D5 provisional) · **Fecha:** 2026-12-25

## Decisión
`plan_definitions` (límites configurables sin deploy) → `entitlements` por usuario/hogar, calculados en servidor a partir de `subscriptions`. Toda comprobación de cuota/función ocurre en la API o worker (`402 ENTITLEMENT_REQUIRED`). FREE incluye 1 hogar con límite de miembros (valor por validar). Pagos (Stripe web; IAP en nativo) en Fase 07.

## Consecuencias
+ Imposible desbloquear premium tocando el cliente; precios/límites ajustables. − Hay que sincronizar webhooks de varios proveedores en el futuro.
