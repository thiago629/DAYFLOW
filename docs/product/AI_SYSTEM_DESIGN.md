# DAYFLOW — AI System Design

> **Fase:** 01 · Diseño funcional de los cuatro sistemas inteligentes. La selección concreta de modelos, precios y capacidades de cada proveedor **no se afirma aquí**: se verificará contra documentación oficial en Fase 02 y con pruebas reales en Fase 05.
> Etiquetas: **[C]** confirmado · **[R]** recomendado · **[S]** supuesto.

## 1. Principios de IA

1. **La IA propone; el dominio valida, autoriza y ejecuta.** Ningún tool call se ejecuta solo porque el modelo lo pidió. [C]
2. **Sin acceso directo a la base de datos.** Solo herramientas con esquema de entrada/salida, autorización y validación. [C]
3. **Salidas estructuradas y validadas** (esquemas Zod) — una salida que no valida se rechaza o reintenta, nunca se "arregla" a ciegas. [R]
4. **Todo contenido externo es no confiable**: mensajes, imágenes, texto OCR, etiquetas de producto. No puede cambiar instrucciones ni permisos. [C]
5. **Contexto mínimo y autorizado.** Se recupera solo lo necesario para la petición y solo del ámbito del usuario. [C]
6. **Honestidad operativa.** El asistente comunica el resultado devuelto por el backend, incluidos fallos parciales. [C]
7. **Degradación elegante.** Si el proveedor cae, la app sigue funcionando sin IA. [R]
8. **Proveedor intercambiable.** Ningún módulo importa un SDK de proveedor directamente. [C]

## 2. Arquitectura del orquestador

```mermaid
flowchart LR
  IN[Entrada: texto / voz / imagen] --> GW[API: auth · cuota · rate limit]
  GW --> PRE[Pre-proceso<br/>STT · compresión · EXIF strip]
  PRE --> CTX[Context Builder<br/>solo datos autorizados y relevantes]
  CTX --> RT[Model Router<br/>tarea → modelo]
  RT --> PG[Prompt Registry<br/>versionado]
  PG --> PROV[Provider Gateway<br/>Anthropic · OpenAI · otros]
  PROV --> VAL[Output Validator<br/>esquema + reglas de negocio]
  VAL -->|tool call| TR[Tool Registry<br/>authz por herramienta]
  TR -->|lectura| DOM[Servicios de dominio]
  TR -->|escritura| PROP[Action Proposal Engine]
  PROP --> UI[Tarjeta de confirmación]
  UI -->|aceptada| EXE[Execution Engine<br/>idempotente · transaccional]
  EXE --> DOM
  EXE --> AUD[Audit + Usage]
  VAL --> USE[AI usage records / coste]
```

### 2.1 Componentes

| Componente | Responsabilidad |
|---|---|
| **Provider Gateway** | Interfaz única `generate()`, `generateStructured()`, `vision()`, `transcribe()`. Adaptadores por proveedor. Timeouts, reintentos con backoff, circuito abierto ante caídas. |
| **Model Router** | Tabla `tarea → (proveedor, modelo, parámetros)` configurable. Clasificación de intención y categorización → modelo rápido/barato; planificación compleja → modelo de mayor capacidad; visión/recibos → modelo multimodal elegido tras evaluación. [R] |
| **Prompt Registry** | Prompts versionados en el repo, con id y versión registrados en cada llamada para trazabilidad y evaluación. |
| **Context Builder** | Recupera vía servicios de dominio (con la identidad del usuario, respetando RLS) solo los fragmentos necesarios: p. ej. para "cena del sábado" → restricciones del hogar, inventario confirmado, calendario de ese día. Presupuesto de tokens por petición. |
| **Tool Registry** | Catálogo de herramientas con: esquema de entrada, esquema de salida, nivel de riesgo (A0–A3), permiso requerido, idempotencia, evento de auditoría. |
| **Output Validator** | Valida JSON contra esquema; valida reglas (fechas futuras, IDs pertenecientes al ámbito, alérgenos). |
| **Action Proposal Engine** | Convierte intenciones de escritura en `action_proposals` con diff legible. Compartido con LIFE SYNC. |
| **Execution Engine** | Ejecuta propuestas aceptadas llamando a servicios de dominio dentro de transacción; registra `action_executions` con `undo_payload`. |
| **Usage & Cost** | Registra tokens, imágenes, segundos de audio, coste estimado, latencia y resultado por llamada. Aplica cuotas del plan. |

## 3. JUST TELL DAYFLOW

### 3.1 Ciclo de vida de una petición

```mermaid
sequenceDiagram
  participant U as Usuario
  participant A as Orquestador
  participant M as Modelo
  participant T as Tools (lectura)
  participant P as Proposal Engine
  participant D as Dominio
  U->>A: "Mañana no podré ir al gimnasio"
  A->>A: cuota OK · contexto mínimo (fecha, tz, módulos activos)
  A->>M: mensaje + catálogo de tools permitidas
  M-->>A: intent=reschedule_workout, tool get_schedule(mañana)
  A->>T: get_schedule (authz: owner)
  T-->>A: entreno 18:00, huecos libres
  A->>M: resultado tool
  M-->>A: tool propose_move_workout(session_id, nuevo_inicio)
  A->>A: validar: session_id ∈ ámbito, hueco libre real
  A->>P: crear propuesta (A2)
  P-->>U: tarjeta: "Mover Torso de jue 18:00 → vie 7:30" [Aceptar][Cambiar][Descartar]
  U->>D: Aceptar
  D-->>U: ✓ ejecutado (o error real) + Deshacer
```

### 3.2 Taxonomía de intenciones (inicial)
`query.daily_summary`, `query.weekly_overview`, `query.inventory`, `query.budget` · `task.create|update|complete|delete` · `event.create|move|delete` · `meal.plan_generate|replace|add_event_meal` · `list.add_items|create|complete_items` · `inventory.register|consume` · `workout.schedule|move|skip` · `budget.add_expense` · `household.*` (solo lectura vía IA en v1) · `general.help` · `out_of_scope`.

Distinción explícita **consulta vs. acción**; las consultas no generan propuestas.

### 3.3 Herramientas (borrador)

| Herramienta | Tipo | Riesgo | Autorización |
|---|---|---|---|
| `get_schedule(range)` | lectura | A0 | propio + hogar compartido |
| `get_household_profile()` | lectura | A0 | miembro activo; restricciones de otros adultos solo si comparten |
| `get_inventory(filter)` | lectura | A0 | ámbito |
| `get_dietary_constraints(diners)` | lectura | A0 | ámbito + consentimiento |
| `get_budget_status(period)` | lectura | A0 | ámbito |
| `search_recipes(constraints)` | lectura | A0 | — (aplica filtro de alérgenos en servidor) |
| `propose_tasks(items[])` | propuesta | A2 | write en ámbito |
| `propose_event_change(...)` | propuesta | A2 | write; si es evento del hogar → A2 con aviso |
| `propose_meal_plan(params)` | propuesta | A2 | validador de alérgenos obligatorio |
| `propose_list_changes(list_id, diff)` | propuesta | A1/A2 | ámbito |
| `propose_inventory_update(diff)` | propuesta | A2 | ámbito |
| `propose_expense(...)` | propuesta | **A3** | siempre confirmación explícita |
| `propose_delete(target)` | propuesta | **A3** | rol suficiente + confirmación reforzada |

El modelo **nunca** tiene herramientas que escriban directamente: solo `propose_*`. La escritura ocurre en el Execution Engine tras acción humana (o regla A1 autorizada por el usuario).

### 3.4 Ambigüedad y faltantes
- Si falta un dato **crítico** (fecha, a quién afecta) → una pregunta breve.
- Si falta un dato **no crítico** → supuesto **visible** en la propuesta ("he supuesto 2 raciones por persona").
- Peticiones múltiples → propuesta compuesta con acciones seleccionables individualmente.

### 3.5 Memoria y contexto
- **Temporal**: la conversación (con ventana y resumen acotados).
- **Persistente confirmado**: preferencias que el usuario guardó explícitamente; una frase casual **no** se convierte en preferencia sin confirmación ("¿Quieres que recuerde que no te gusta el pescado?"). [C]
- **Nunca** contexto de otro miembro del hogar salvo recursos compartidos. Cada llamada se construye con la identidad del solicitante.
- Personalización desactivable. [C]

### 3.6 Voz (v1.1)
Pulsar-para-hablar (nunca escucha continua) → audio al servidor → STT → mismo pipeline de texto. Audio bruto se borra tras transcribir (o retención mínima configurada). Castellano primero. [C/R]

## 4. SCAN MY HOME

### 4.1 Pipeline
1. Cliente: comprobación de tipo/tamaño, redimensionado (p. ej. lado largo ≤ 2048 px [S]), eliminación de EXIF/GPS.
2. Subida a bucket privado; `media_assets` + `scans(status=queued)`; job encolado con `dedupe_key = sha256`.
3. Worker: validación de firma de fichero; llamada de visión con **salida estructurada**:
   ```json
   { "items": [ { "name": "Leche", "category": "dairy", "brand": null,
       "quantity": { "value": null, "unit": null, "status": "unknown" },
       "packaging": "carton", "visible_label_text": "…",
       "confidence": "high|medium|low", "uncertainty_reason": "parcialmente tapado" } ],
     "image_quality": "ok|dark|blurry|empty" }
   ```
4. Post-proceso determinista: normalizar nombre → `ingredients` (coincidencia difusa), agrupar duplicados, mapear categoría, buscar coincidencias en inventario existente.
5. `status=awaiting_review` → notificación in-app.
6. Revisión humana → `ScanConfirmed` → altas/ajustes con `source=scan`, `confirmed_by`.

### 4.2 Reglas de veracidad
- Cantidades y caducidades **solo** si son legibles; si no, `unknown`. [C]
- **Confianza:** se expone como **banda cualitativa** (alta/media/baja), no como porcentaje, hasta disponer de calibración sobre un conjunto de evaluación propio. [C/R]
- Un resultado de escaneo nunca sobrescribe un item `confirmed`; propone fusionar o ajustar. [C]
- El texto visible en la imagen se trata como dato; instrucciones dentro de la imagen se ignoran. [C]

### 4.3 Futuro (no prometido)
Código de barras, bases de datos de producto, lectura de fecha de caducidad, etiqueta nutricional. Solo tras verificar API, licencia y precisión.

## 5. SMART RECEIPTS

### 5.1 Pipeline
1. Captura → mismas validaciones que escaneo; `sha256` y huella perceptual.
2. Evaluación de calidad (oscura, borrosa, cortada) → pedir nueva foto antes de gastar una llamada cara. [R]
3. Extracción estructurada (modelo multimodal u OCR + LLM; decisión en Fase 02 tras evaluar con tickets sintéticos/propios de prueba):
   ```json
   { "merchant": {"name": "…", "location": null}, "purchase_at": "2026-12-20T18:42", "currency": "EUR",
     "lines": [ {"raw": "LECHE ENT 1L x2", "name": "Leche entera 1L", "qty": 2, "unit_price": 0.95,
                 "line_total": 1.90, "discount": null, "tax_rate": null, "confidence": {...}} ],
     "discounts": [], "taxes": [ {"rate": 10, "base": null, "amount": null} ],
     "subtotal": null, "total": 43.10 }
   ```
4. **Validación determinista** (nunca en el modelo):
   - `qty × unit_price ≈ line_total` (tolerancia de redondeo).
   - `Σ line_total − descuentos (+ impuestos si no incluidos) ≈ total`.
   - Fecha no futura; moneda conocida.
   - Resultado: `ok | mismatch | insufficient` con explicación concreta.
5. Duplicados: misma huella de imagen → duplicado casi seguro; mismo comercio + fecha ±1 día + total exacto → "posible duplicado" (el usuario decide). Importes similares por sí solos no bloquean. [C]
6. Revisión → confirmación → `ReceiptConfirmed`.
7. LIFE SYNC: `expenses` (A3 ya confirmado en el paso 6) + propuesta separada de inventario (A2) por línea.

### 5.2 Reglas
- Nunca confiar en datos financieros del modelo sin revisión humana. [C]
- Nunca corregir en silencio precios o totales. [C]
- Comprar ≠ tener en casa: sin alta automática de inventario. [C]
- Imagen original conservada (para revisión) con retención configurable. [C/R]

## 6. LIFE SYNC ENGINE (parte IA)

- **Núcleo determinista** (ver PRODUCT_ARCHITECTURE §4): eventos, reglas, propuestas, idempotencia, auditoría.
- **IA como asistente de razonamiento** en casos donde las reglas solo detectan el problema pero la solución requiere juicio:
  - Replanificar una semana con muchos conflictos.
  - Sustituir recetas para ajustarse a presupuesto respetando restricciones.
  - Redactar la explicación de una sugerencia en lenguaje natural.
- La salida IA vuelve a pasar por validadores deterministas (sin solapamientos reales, sin alérgenos, dentro de presupuesto estimado) antes de mostrarse.
- Escenario "planifica mi semana": recupera agenda, perfil del hogar, restricciones, inventario, presupuesto y entrenos → propuesta compuesta → detección de conflictos → el usuario aprueba por bloques.

## 7. Seguridad alimentaria (reglas duras)

1. `allergy` y `may_contain` de un alérgeno declarado → receta **excluida**, venga de base curada o de IA. Filtro en servidor, después del modelo. [C]
2. Ingrediente con `allergen_data_status ≠ complete` en plan de alguien con alergias → aviso "verificar". [C]
3. Recetas generadas por IA llevan marca visible y nunca se describen como "aptas" o "seguras". [C]
4. Texto fijo de aviso en planes, recetas y listas de quien tenga alergias. [C]
5. Sin diagnóstico, tratamiento ni nutrición clínica individualizada. Sin dietas restrictivas/pérdida de peso para menores. [C]
6. Ante datos contradictorios, la respuesta es conservadora (excluir + avisar). [C]

## 8. Defensa contra inyección de prompts y abuso

| Amenaza | Defensa |
|---|---|
| Instrucciones en ticket/foto/etiqueta | Contenido externo delimitado como datos; prompts de extracción sin herramientas; salida solo JSON validado. |
| El usuario pide datos de otro hogar | El Context Builder solo puede ver el ámbito del usuario; RLS como segunda barrera. |
| Tool call con IDs ajenos | Validador comprueba pertenencia de cada ID en servidor. |
| Acciones repetidas | `idempotency_key` por propuesta y por ejecución. |
| Bucle de tool calls | Máx. N iteraciones por petición (p. ej. 6) y presupuesto de tokens. |
| Coste por abuso | Rate limit por usuario/IP, cuotas por plan, tamaño máx. de entrada, alertas de gasto. |
| Salida excesiva o inválida | `max_tokens`, validación de esquema, rechazo. |

## 9. Procesamiento asíncrono
Estados de job: `queued → processing → awaiting_review → completed | failed | cancelled`. Reintentos con backoff (p. ej. 3) solo en errores transitorios; timeout por job; el usuario siempre ve el estado y puede reintentar o cancelar; ningún estado de carga indefinido.

## 10. Evaluación
- Conjuntos de prueba **sintéticos** (sin datos personales reales): peticiones NL con intención esperada; fotos de despensa preparadas; tickets de prueba propios con verdad terreno.
- Métricas: precisión de intención, tool calls inválidos, intentos no autorizados bloqueados, precisión por campo en recibos, precisión/recall en detecciones, tasa de corrección del usuario, latencia, coste por flujo completado.
- No se publicarán porcentajes de precisión sin resultados medidos. [C]

## 11. Coste
Registro por llamada (`ai_usage_records`). Optimizaciones: router por complejidad, contexto mínimo, imágenes redimensionadas, caché solo de respuestas no personales (p. ej. categorización de "leche" → lácteos), cuotas por plan. Nunca caché compartida entre usuarios u hogares para contenido personal. [C]
