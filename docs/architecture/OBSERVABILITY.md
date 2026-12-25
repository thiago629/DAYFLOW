# DAYFLOW — Observability & Operations

> **Fase:** 02 · Diseño. Implementación progresiva desde F0; operación completa en Fase 08.

## 1. Pilares

| Pilar | Herramienta | Qué |
|---|---|---|
| Errores + trazas | Sentry (Next.js + Node worker) | Excepciones, transacciones API, spans de llamadas IA y BD |
| Logs | pino (JSON) → logs de Vercel/Fly; drain a proveedor si hace falta | `request_id`, `user_id` seudónimo, ruta, latencia, código |
| Métricas de negocio/IA | tablas propias (`ai_usage_records`, `ai_jobs`, `action_executions`) + vistas SQL | coste, fallos, correcciones |
| Analítica de producto | PostHog UE (Fase 07) | funnels de activación/retención |
| Uptime | monitor externo sobre `/api/health` | disponibilidad |

## 2. Señales y alertas iniciales

| Señal | Umbral de alerta (inicial) | Severidad |
|---|---|---|
| Tasa de 5xx API | > 2 % en 5 min | Alta |
| `/api/health` caído | 2 comprobaciones seguidas | Crítica |
| Edad del job más antiguo en cola | > 5 min | Alta |
| Jobs `failed` por tipo | > 10 % en 1 h | Media |
| Fallos del proveedor IA | > 20 % en 10 min → circuito abierto | Alta |
| Gasto IA del día | > 80 % del tope | Alta; 100 % → degradación automática |
| Recibos con `arithmetic_check=mismatch` | tendencia > 30 % semanal | Media (calidad) |
| Errores de política RLS / 403 inusuales por usuario | pico anómalo | Alta (posible sondeo) |
| Fallos de envío de recordatorios | > 5 % | Media |
| Backup diario no completado | 1 vez | Crítica |

Canal: email + Slack/Telegram del equipo; sin datos personales en el texto de la alerta.

## 3. Privacidad en telemetría
- `beforeSend` de Sentry elimina cuerpos de petición, cabeceras de auth, cookies y campos marcados (`dietary_*`, `raw_text`, `content`, `notes`).
- Sin replays de sesión en pantallas con datos S2/S3 (o desactivados por completo al inicio).
- IDs de usuario seudonimizados (hash con sal) en logs y analítica.
- Prompts y respuestas IA **no** se registran en logs; solo metadatos (modelo, tokens, latencia, resultado). Depuración de contenido solo con consentimiento explícito del usuario en un reporte.

## 4. Métricas de calidad IA (de `docs/product` §métricas)
Precisión por campo de recibos (vs. lo confirmado), % detecciones aceptadas sin editar, % propuestas aceptadas/rechazadas, tool calls inválidos, coste por flujo completado, latencia p95 por workflow.

## 5. Backups y recuperación (propuesta)
- Supabase plan de pago con backups diarios; evaluar PITR cuando haya usuarios de pago.
- Storage: los buckets no siempre entran en el backup de BD — **verificar**; si no, copia periódica a bucket en otra cuenta/región UE.
- Objetivos iniciales: **RPO 24 h** (MVP), **RTO 8 h**; revisar al introducir pagos.
- Restauración probada en proyecto aislado **antes** de la beta pública; ejercicio trimestral.

## 6. Respuesta a incidentes (resumen; runbooks en Fase 08)
Detección → clasificación (crítica/alta/media/baja) → contención (p. ej. desactivar feature flag de IA, revocar claves) → investigación → remediación → verificación → comunicación (y notificación a la AEPD en 72 h si hay brecha de datos personales que lo exija — confirmar con jurista) → post-mortem.
