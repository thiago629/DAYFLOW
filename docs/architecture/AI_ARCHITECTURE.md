# DAYFLOW — AI Architecture

> **Fase:** 02 · Implementación técnica de lo definido en `docs/product/AI_SYSTEM_DESIGN.md`. Se construye en Fase 05.

## 1. Paquete `packages/ai`

```
packages/ai/src/
├── gateway/
│   ├── types.ts          # AIProvider: generateText, generateStructured, analyzeImage, transcribe
│   ├── anthropic.ts      # adaptador SDK oficial
│   ├── fake.ts           # proveedor determinista para tests y local
│   └── resilience.ts     # timeout, retry con backoff+jitter, circuit breaker
├── router.ts             # task → { provider, model, maxTokens, temperature }
├── prompts/              # prompts versionados: intent@v1.md, receipt-extract@v2.md …
├── context/              # builders por intención (mínimo necesario)
├── tools/                # registry + una carpeta por tool (schema, authz, handler)
├── validators/           # esquemas Zod de salida + reglas post-modelo (alérgenos, IDs, fechas)
├── workflows/            # assistant.ts, scan.ts, receipt.ts, weekly-plan.ts
└── usage/                # registro de tokens, coste, cuotas
```

### 1.1 Interfaz del proveedor
```ts
interface AIProvider {
  id: 'anthropic' | 'fake' | string;
  generateStructured<T>(req: {
    model: string; system: string; messages: Msg[];
    schema: ZodType<T>; tools?: ToolSpec[]; maxTokens: number; signal?: AbortSignal;
  }): Promise<{ output: T | ToolCall[]; usage: Usage; raw: unknown }>;
  analyzeImage<T>(req: { model: string; image: ImageRef; prompt: string; schema: ZodType<T> }): Promise<{ output: T; usage: Usage }>;
  transcribe?(req: { audio: AudioRef; language: 'es' | 'en' }): Promise<{ text: string; usage: Usage }>;
}
```
Ningún módulo fuera de `packages/ai/gateway` importa un SDK de proveedor.

### 1.2 Router (configuración inicial, ajustable sin deploy vía tabla `ai_routes`)

| Tarea | Modelo inicial | Fallback | Motivo |
|---|---|---|---|
| `intent.classify` | Claude Haiku 5.5 | reglas + pregunta al usuario | Barato y rápido |
| `list.categorize` | reglas → Haiku 5.5 | categoría "otros" | Mayoría resuelta por diccionario |
| `assistant.turn` | Claude Sonnet 5.6 | modo degradado sin IA | Tools + razonamiento |
| `receipt.extract` | Claude Sonnet 5.6 (visión) | revisión manual completa | Elegir tras evaluación |
| `scan.detect` | Claude Sonnet 5.6 (visión) | alta manual | Elegir tras evaluación |
| `plan.weekly` | Sonnet 5.6; Opus 5.6 solo si la evaluación lo justifica | plan manual | Coste vs. calidad |

**Sin failover silencioso** entre proveedores para tareas de visión/financieras: cambiar de modelo altera precisión; se degrada a modo manual y se alerta.

## 2. Ciclo de vida de una petición IA

```mermaid
sequenceDiagram
  autonumber
  participant C as Cliente
  participant API as API /assistant
  participant Q as Cuotas
  participant CB as Context Builder
  participant GW as Gateway
  participant P as Proveedor
  participant V as Validator
  participant TR as Tool Registry
  participant D as Dominio
  participant PE as Proposal Engine
  C->>API: mensaje
  API->>Q: check(user, 'assistant')
  Q-->>API: ok / 402
  API->>CB: build(intent hints, ctx usuario)
  CB->>D: lecturas mínimas (con JWT del usuario)
  API->>GW: generateStructured(system, msgs, tools permitidas)
  GW->>P: request (timeout 30 s)
  P-->>GW: tool_use get_inventory
  GW->>V: validar args
  V->>TR: ejecutar (A0, authz)
  TR->>D: inventory.list(ctx)
  D-->>TR: datos
  TR-->>GW: tool_result
  GW->>P: continuar (máx. 6 iteraciones)
  P-->>GW: tool_use propose_meal_plan
  GW->>V: validar (IDs en ámbito, alérgenos, fechas)
  V->>PE: crear action_proposal (A2)
  PE-->>API: proposal
  API-->>C: SSE: mensaje + tarjeta de propuesta
  API->>Q: registrar uso y coste
```

## 3. Tool Registry

```ts
defineTool({
  name: 'propose_list_changes',
  risk: 'A2',
  input: z.object({ listId: z.string().uuid(), add: z.array(itemSchema).max(100), remove: z.array(z.string().uuid()).max(100) }),
  output: proposalRefSchema,
  authorize: (ctx, input) => lists.canWrite(ctx, input.listId),   // servidor, no modelo
  idempotencyKey: (ctx, input) => hash(ctx.conversationTurnId, 'propose_list_changes', input),
  handler: (ctx, input) => proposals.create(ctx, { kind: 'list_diff', ...input }),
  audit: 'ai.proposal.created',
});
```
- Herramientas expuestas al modelo según intención + plan del usuario (no todas siempre).
- Solo herramientas `get_*` (A0) y `propose_*`. **No existen tools de escritura directa.**

## 4. Workflows de visión

```mermaid
flowchart LR
  subgraph Cliente
    A[Foto] --> B[HEIC→JPEG, resize ≤2048px, strip EXIF]
    B --> C[POST /uploads → URL firmada]
    C --> D[PUT a Storage privado]
    D --> E[POST /scans o /receipts]
  end
  E --> F[(ai_jobs: queued, dedupe=sha256)]
  F --> W[Worker]
  W --> G[Verifica firma de fichero y dimensiones]
  G --> H{Calidad mínima?}
  H -->|no| I[failed: IMAGE_QUALITY → pedir otra foto]
  H -->|sí| J[analyzeImage + schema]
  J --> K[Validación determinista<br/>scan: normalizar/dedupe · receipt: aritmética/duplicados]
  K --> L[(awaiting_review)]
  L --> N[Notificación in-app]
```

- El worker descarga la imagen con la service key y la envía como **base64** (no URL pública).
- Prompts de extracción **sin tools**; la salida solo puede ser el JSON del esquema.
- El texto de la imagen se inserta delimitado como dato no confiable.

## 5. Contexto y memoria
- Ventana de conversación: últimos N turnos + resumen acotado (tope de tokens por petición, p. ej. 8k de contexto recuperado).
- Preferencias persistentes solo vía acción explícita del usuario (`propose_save_preference`, A2).
- Cada petición se construye con el `RequestContext` del solicitante; nunca se reutiliza contexto entre usuarios.
- Prompt caching para el prompt de sistema + definiciones de tools (estables entre peticiones).

## 6. Cuotas y coste
- `ai_usage_records` por llamada (tokens entrada/salida/caché, tokens visuales, modelo, coste estimado en micro-USD con tabla de precios versionada).
- Cuotas por plan en `plan_definitions` (p. ej. FREE: 10 mensajes/día, 0 escaneos; PLUS: más). Valores definitivos tras medir coste en beta.
- **Tope global diario** (`AI_DAILY_SPEND_CAP_USD`): al superarlo, IA en modo degradado y alerta.

## 7. Evaluación
- `tests/fixtures/ai/`: casos sintéticos (peticiones NL, fotos preparadas, tickets de prueba propios con verdad terreno).
- Script `pnpm eval:<workflow>` ejecuta contra proveedor real con tope de gasto y produce métricas (precisión por campo, tool calls inválidos, latencia, coste). Resultados versionados en `docs/ai/AI_EVALUATION.md` (Fase 05).
- Gate: un cambio de modelo o prompt requiere evaluación igual o mejor.
