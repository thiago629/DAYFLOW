# DAYFLOW — Scalability & Cost Model

> **Fase:** 02 · Estimaciones con supuestos explícitos.
> **Verificado** (documentación oficial de Anthropic, 2026-12-25): precios de modelos Claude y fórmula de tokens de imagen.
> **No verificado**: precios de Supabase, Vercel, Fly/Railway, Sentry, PostHog, email, segundo proveedor IA. Se marcan como *estimación* y deben confirmarse antes de comprometer presupuesto.

## 1. Coste unitario de IA (verificado + supuestos de tamaño)

Precios (USD/MTok): Haiku 5.5 $0.10 in / $0.50 out · Sonnet 5.6 $2 in / $10 out · caché hit Sonnet 5.6 $0.10.
Imagen: `⌈w/28⌉ × ⌈h/28⌉` tokens; foto 1.008×1.512 px ≈ 36×54 = 1.944 tokens.

| Operación | Supuesto de tamaño | Cálculo | Coste estimado |
|---|---|---|---|
| Clasificar intención (Haiku) | 500 in / 100 out | 0,00005 + 0,00005 | **≈ $0,0001** |
| Categorizar item no resuelto por reglas (Haiku) | 300 / 50 | — | **≈ $0,00006** |
| Turno de asistente con tools (Sonnet) | 3 llamadas × (2k in sin caché + 4k caché + 500 out) | 3 × (0,004 + 0,0004 + 0,005) | **≈ $0,028** |
| Extracción de recibo (Sonnet visión) | 2k tokens imagen + 1k prompt / 1,5k out | 0,006 + 0,015 | **≈ $0,021** |
| Escaneo de despensa (Sonnet visión) | 2k imagen + 1k prompt / 1,2k out | 0,006 + 0,012 | **≈ $0,018** |
| Plan semanal IA (Sonnet) | 8k in / 4k out | 0,016 + 0,04 | **≈ $0,056** |

## 2. Perfil de uso mensual por usuario activo (supuestos a validar en beta)

| Plan | Mezcla | Uso IA/mes | Coste IA/mes |
|---|---|---|---|
| FREE | 70 % | 10 turnos de asistente, 0 escaneos/recibos | ≈ $0,28 |
| PLUS | 25 % | 60 turnos, 8 recibos, 4 escaneos, 4 planes | ≈ 1,68 + 0,17 + 0,07 + 0,22 = **$2,14** |
| FAMILY | 5 % | 100 turnos, 15 recibos, 8 escaneos, 4 planes | ≈ 2,80 + 0,32 + 0,14 + 0,22 = **$3,48** |
| **Media ponderada** | | | **≈ $0,90 / usuario activo / mes** |

### ⚠️ Hallazgo importante
Con los precios experimentales del brief (PLUS €3,99, FAMILY €5,99), **la IA podría consumir más del 50 % del ingreso bruto** de un usuario PLUS intensivo, antes de comisiones de pago/stores, IVA e infraestructura. Medidas obligatorias:
1. Enrutar más turnos simples del asistente a Haiku 5.5 (≈ 20× más barato) cuando la evaluación lo permita.
2. Resolver la mayoría de acciones sin IA (reglas, formularios rápidos).
3. Cuotas por plan desde la beta; tope diario global.
4. Prompt caching del sistema + tools; Batch API para reprocesos.
5. Revalidar precios con datos reales de coste por flujo antes de fijarlos (Fase 07).

## 3. Infraestructura (estimaciones NO verificadas)

| Componente | 100 MAU | 1.000 MAU | 10.000 MAU | 100.000 MAU |
|---|---|---|---|---|
| Supabase (BD+Auth+Storage+Realtime) | plan de pago base (*~25–50 $*) | base + uso (*~50–100 $*) | instancia mayor (*~200–600 $*) | instancia dedicada/réplicas (*~2–6 k$*) |
| Vercel | plan Pro (*~20 $/miembro*) | idem + uso | *~100–400 $* | *~1–3 k$* o alternativa |
| Worker (Fly/Railway) | 1 máquina pequeña (*~5–15 $*) | idem | 2–4 máquinas (*~50–150 $*) | autoescalado (*~0,5–1,5 k$*) |
| Sentry / logs | gratis–*26 $* | *~26–80 $* | *~80–300 $* | *~0,5–2 k$* |
| Email transaccional | gratis | *~20 $* | *~50–100 $* | *~0,3–1 k$* |
| **IA (de §2, ~0,90 $/MAU)** | **~90 $** | **~900 $** | **~9.000 $** | **~90.000 $** |
| **Total orientativo/mes** | **~150–250 $** | **~1–1,3 k$** | **~9,5–11 k$** | **~95–105 k$** |

Conclusión: **la IA domina el coste a partir de ~1.000 usuarios**; la infraestructura clásica es secundaria. La optimización debe centrarse en IA.

### Almacenamiento
Supuesto: 12 fotos/mes por usuario PLUS/FAMILY × ~400 KB tras compresión; escaneos borrados a 30 días; recibos conservados. A 10.000 MAU (30 % de pago): ~3.000 × 8 recibos × 0,4 MB × 12 meses ≈ **115 GB/año** de recibos. Manejable; aplicar política de retención/archivado.

## 4. Puntos de escalado (cuándo cambiar algo)

| Señal medida | Acción |
|---|---|
| Conexiones a BD saturadas | Pooler (Supavisor) en modo transacción para serverless; revisar consultas |
| CPU BD > 70 % sostenido | Índices / subir instancia; réplica de lectura para informes |
| Cola con retraso > 1 min sostenido | Más workers; si el outbox compite con la carga OLTP → mover cola a servicio gestionado |
| Realtime: muchas conexiones | Limitar a listas abiertas; evaluar coste |
| Coste IA/MAU > objetivo | Ajustar router, cuotas, prompts |
| > 100k MAU | Revisar arquitectura (particionado de tablas grandes: `domain_events`, `audit_logs`, `ai_usage_records`) |

No se introducen microservicios, multi-región ni Kubernetes sin una métrica que lo justifique.

## 5. Funciones caras y optimizaciones
1. **Asistente con tools** — caché de prompt, Haiku para intenciones simples, límite de iteraciones.
2. **Visión (escaneo/recibos)** — reducir resolución (≤ ~1.500 px lado largo suele bastar para tickets; validar), rechazar fotos de mala calidad antes de llamar al modelo, cuotas.
3. **Plan semanal IA** — plantillas y base curada primero; IA solo para huecos.
4. **Realtime** — solo en listas activas.
5. **Recordatorios/push** — agrupación y horas de silencio.
