# DAYFLOW — API Architecture

> **Fase:** 02 · Contratos representativos. No se implementan todos los endpoints en esta fase.

## 1. Convenciones

| Aspecto | Regla |
|---|---|
| Estilo | REST JSON sobre HTTPS, `/api/v1/...` |
| Auth | Cookie de sesión Supabase (web, HttpOnly) o `Authorization: Bearer <jwt>` (futura app móvil) |
| Ámbito | Recursos de hogar bajo `/households/{householdId}/...`; personales bajo `/me/...` |
| Validación | Zod en entrada y salida; campos desconocidos rechazados |
| IDs | UUID; nunca enteros secuenciales |
| Fechas | ISO-8601 con zona (`2026-12-27T20:00:00+01:00`); fechas puras `YYYY-MM-DD` |
| Dinero | `{ "amount_minor": 4310, "currency": "EUR" }` (céntimos enteros) |
| Paginación | Cursor: `?limit=50&cursor=<opaco>` → `{ data, next_cursor }` |
| Idempotencia | Cabecera `Idempotency-Key` obligatoria en POST de efectos consecuentes (confirmar recibo, ejecutar propuesta, registrar gasto); se guarda 24 h |
| Concurrencia | `version` en recursos editables por varios; `If-Match: <version>` → 409 si cambió |
| Rate limit | Por usuario y por IP; cabeceras `RateLimit-*`; 429 con `Retry-After` |
| Versionado | Prefijo `/v1`; cambios incompatibles → `/v2` |

## 2. Formato de respuesta y errores

Éxito:
```json
{ "data": { ... }, "meta": { "request_id": "req_..." } }
```
Error:
```json
{ "error": { "code": "FORBIDDEN", "message": "No tienes permiso para esta acción.",
             "details": [{ "path": "role", "issue": "insufficient" }], "request_id": "req_..." } }
```

| HTTP | `code` | Uso |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Entrada inválida |
| 401 | `UNAUTHENTICATED` | Sin sesión |
| 403 | `FORBIDDEN` | Autenticado sin permiso (cuando no revela existencia) |
| 404 | `NOT_FOUND` | No existe **o** no es visible (por defecto para recursos ajenos, evita enumeración) |
| 409 | `CONFLICT` / `VERSION_MISMATCH` / `DUPLICATE` | Concurrencia, duplicado |
| 402 | `ENTITLEMENT_REQUIRED` | Función de pago o cuota agotada |
| 422 | `BUSINESS_RULE` | Regla de negocio (p. ej. receta con alérgeno) |
| 429 | `RATE_LIMITED` | Límite superado |
| 503 | `AI_UNAVAILABLE` | Proveedor IA caído (el resto sigue funcionando) |
| 500 | `INTERNAL` | Error no controlado (reportado a Sentry, sin detalles al cliente) |

## 3. Mapa de recursos

| Módulo | Endpoints representativos |
|---|---|
| Perfil | `GET/PATCH /me`, `GET/PUT /me/preferences`, `GET/PUT /me/notification-preferences`, `POST /me/consents`, `POST /me/export`, `DELETE /me` |
| Hogares | `POST /households`, `GET /households`, `GET/PATCH /households/{id}`, `GET /households/{id}/members`, `PATCH/DELETE /households/{id}/members/{userId}`, `POST /households/{id}/invitations`, `DELETE /households/{id}/invitations/{invId}`, `POST /invitations/accept`, `POST /households/{id}/dependents` |
| Planner | `GET/POST /me/tasks`, `GET/POST /households/{id}/tasks`, `PATCH/DELETE /tasks/{taskId}`, `GET /calendar?from&to&scope=all`, `POST /calendar/events`, `PATCH/DELETE /calendar/events/{id}` |
| Listas | `GET/POST /households/{id}/lists`, `GET/POST /me/lists`, `PATCH/DELETE /lists/{listId}`, `POST /lists/{listId}/items`, `POST /lists/{listId}/items:parse` (texto libre), `PATCH/DELETE /lists/{listId}/items/{itemId}` |
| Comidas | `GET/PUT /dietary-profiles/{id}`, `GET /recipes?q&exclude_allergens`, `POST /recipes`, `POST /meal-plans`, `PATCH /meal-plans/{id}`, `POST /meal-plans/{id}/items`, `POST /meal-plans/{id}:confirm`, `GET /meal-plans/{id}/requirements` |
| Inventario | `GET/POST /households/{id}/inventory`, `PATCH /inventory/{itemId}`, `POST /inventory/{itemId}/movements`, `GET/POST /inventory-locations` |
| Escaneo | `POST /scans` (crea job tras upload), `GET /scans/{id}`, `POST /scans/{id}:confirm` |
| Recibos | `POST /receipts`, `GET /receipts/{id}`, `PATCH /receipts/{id}` (correcciones), `POST /receipts/{id}:confirm`, `POST /receipts/{id}/inventory:confirm` |
| Presupuesto | `GET/POST /budgets`, `GET /budgets/{id}/summary?period`, `POST /expenses`, `PATCH/DELETE /expenses/{id}` |
| Fitness | `GET/POST /me/workout-plans`, `POST /me/workout-sessions`, `PATCH /workout-sessions/{id}` |
| Asistente | `POST /assistant/conversations`, `POST /assistant/conversations/{id}/messages` (stream SSE), `GET /assistant/conversations/{id}` |
| LIFE SYNC | `GET /proposals?status=pending`, `POST /proposals/{id}:accept` (con selección parcial), `POST /proposals/{id}:reject`, `POST /executions/{id}:undo` |
| Uploads | `POST /uploads` → URL firmada de subida + `media_id` |
| Entitlements | `GET /me/entitlements` (fuente de verdad del servidor) |

## 4. Ejemplos de contrato

### 4.1 Añadir items por texto libre
`POST /api/v1/lists/{listId}/items:parse`
```json
{ "text": "leche, 2 kg de arroz y pan" }
```
→ `200`
```json
{ "data": { "items": [
  { "name": "Leche", "quantity": null, "unit": null, "category": "dairy", "parsed_by": "rules" },
  { "name": "Arroz", "quantity": 2, "unit": "kg", "category": "pantry", "parsed_by": "rules" },
  { "name": "Pan", "quantity": null, "unit": null, "category": "bakery", "parsed_by": "rules" } ],
  "saved": false } }
```
(Es una vista previa; se guarda con `POST /lists/{id}/items` en lote.)

### 4.2 Confirmar plan de comidas
`POST /api/v1/meal-plans/{id}:confirm` · `Idempotency-Key: 7d1…` · `If-Match: 3`
→ `200`
```json
{ "data": { "plan": { "id": "…", "status": "confirmed", "version": 4 },
  "proposals": [ { "id": "prop_…", "kind": "shopping_list_diff", "risk": "A1",
     "status": "auto_applied", "undo_until": "2026-12-25T18:40:00Z",
     "summary": "Añadidos 14 productos a «Súper semana»; 3 ya estaban en casa." } ],
  "warnings": [ { "code": "ALLERGEN_DATA_INCOMPLETE", "ingredient": "Salsa pesto",
     "message": "Datos de alérgenos incompletos: verifica la etiqueta." } ] } }
```

### 4.3 Recibo: revisión y confirmación
`GET /api/v1/receipts/{id}` → `200`
```json
{ "data": { "status": "awaiting_review", "merchant_name": "Supermercado X",
  "purchase_at": "2026-12-20T18:42:00+01:00",
  "total": { "amount_minor": 4310, "currency": "EUR" },
  "arithmetic_check": { "status": "mismatch", "lines_sum_minor": 4120,
     "explanation": "Las líneas suman 41,20 €, el total indica 43,10 €." },
  "possible_duplicate_of": null,
  "lines": [ { "id": "…", "raw_text": "LECHE ENT 1L x2", "name": "Leche entera 1L",
     "quantity": 2, "unit_price_minor": 95, "line_total_minor": 190,
     "confidence": { "name": "high", "price": "high" } } ] } }
```
`POST /api/v1/receipts/{id}:confirm` · `Idempotency-Key`
```json
{ "version": 2, "budget_category_id": "…", "corrections": [ { "line_id": "…", "line_total_minor": 380 } ] }
```
→ `200 { "data": { "expense_id": "…", "inventory_proposal_id": "prop_…" } }`

### 4.4 Mensaje al asistente (SSE)
`POST /api/v1/assistant/conversations/{id}/messages`
```json
{ "text": "El sábado vienen seis personas a cenar y tengo 70 euros", "household_id": "…" }
```
Eventos SSE:
```
event: status      data: {"phase":"understanding"}
event: tool        data: {"name":"get_dietary_constraints","status":"ok"}
event: message     data: {"delta":"Preparo una propuesta para 6 personas…"}
event: proposal    data: {"id":"prop_…","risk":"A2","actions":[{"id":"a1","kind":"meal_plan.add_item",...},{"id":"a2","kind":"list.create",...}],"estimated_cost":{"amount_minor":5800,"currency":"EUR","is_estimate":true}}
event: done        data: {"usage":{"remaining_today":17}}
```

### 4.5 Aceptar propuesta parcialmente
`POST /api/v1/proposals/{id}:accept` · `Idempotency-Key`
```json
{ "action_ids": ["a1", "a2"] }
```
→ `200`
```json
{ "data": { "execution_id": "exe_…", "status": "partial",
  "results": [ { "action_id": "a1", "status": "succeeded" },
               { "action_id": "a2", "status": "failed", "error": { "code": "CONFLICT" } } ],
  "undo_until": "2026-12-25T18:45:00Z" } }
```

### 4.6 Invitaciones
`POST /api/v1/households/{id}/invitations` `{ "role": "member", "email": null }` → `201 { "data": { "invitation_url": "https://app…/join#t=<token>", "expires_at": "…" } }` (el token solo se devuelve una vez; se guarda su hash).
`POST /api/v1/invitations/accept` `{ "token": "…" }` → `200` · inválido/caducado/usado → `410 { "code": "INVITATION_INVALID" }` (mismo mensaje para todos los casos).

## 5. Rate limits iniciales (ajustables)

| Grupo | Límite |
|---|---|
| Auth (login, recuperación) | 5/min por IP+email (Supabase Auth + capa propia) |
| CRUD general | 120/min por usuario |
| Asistente | según plan (p. ej. FREE 10/día) + 10/min |
| Uploads / escaneos / recibos | según plan + 5/min |
| Exportación de datos | 1/día |

Implementación inicial: contador en Postgres (ventana deslizante) o Upstash Redis si la latencia lo exige.
