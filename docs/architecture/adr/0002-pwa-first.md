# ADR-0002 — PWA (Next.js) primero, nativo (Expo) después

- **Estado:** Propuesto (decisión D1 provisional) · **Fecha:** 2026-12-25

## Contexto
Producto mobile-first con equipo pequeño; hace falta también web comercial.

## Decisión
MVP y beta como PWA con Next.js App Router. App Expo en Fase 07 si la retención lo justifica, reutilizando `packages/*`.

## Alternativas
- **Expo primero:** mejor cámara/push, pero revisión de stores, compras in-app y web aparte.
- **Ambos:** duplica UI y QA.

## Consecuencias
+ Un código, despliegue instantáneo, coste bajo. − Push en iOS solo con PWA instalada; experiencia de cámara menos pulida; sin presencia en stores. Mitigación: email + in-app como canales base.
