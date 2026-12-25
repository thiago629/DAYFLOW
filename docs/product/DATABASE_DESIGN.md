# DAYFLOW — Conceptual Database Design

> **Fase:** 01 · Modelo **conceptual** (entidades, relaciones, propiedad). Tipos exactos, índices definitivos y políticas RLS en SQL se cierran en Fase 02/04.
> Motor previsto: PostgreSQL. Claves primarias UUID. Timestamps `created_at`/`updated_at` en `timestamptz` en todas las tablas.

## 1. Reglas de propiedad (tenancy)

Todo recurso de dominio pertenece a **exactamente un ámbito**:

| Columna | Significado |
|---|---|
| `owner_user_id` | Recurso **personal**. Solo su dueño (y quien él autorice explícitamente) puede verlo. |
| `household_id` | Recurso **del hogar**. Visible para miembros activos según rol. |

Restricción: `CHECK ((owner_user_id IS NULL) <> (household_id IS NULL))` — uno y solo uno. [R]

Pertenecer a un hogar **no** da acceso a recursos personales de otros miembros. [C]

Campos de procedencia en entidades alimentadas por IA/escaneo/recibos: `source` (`manual|scan|receipt|ai|rule|import`), `confidence` (nullable), `data_status` (`confirmed|estimated|unknown`), `confirmed_at`, `confirmed_by`. [R]

## 2. Diagrama de entidades

```mermaid
erDiagram
  USERS ||--|| PROFILES : "1:1"
  PROFILES ||--o{ HOUSEHOLD_MEMBERSHIPS : has
  HOUSEHOLDS ||--o{ HOUSEHOLD_MEMBERSHIPS : has
  HOUSEHOLDS ||--o{ HOUSEHOLD_INVITATIONS : issues
  HOUSEHOLDS ||--o{ DEPENDENT_PROFILES : includes
  PROFILES ||--o{ USER_CONSENTS : gives

  PROFILES ||--o| DIETARY_PROFILES : "persona"
  DEPENDENT_PROFILES ||--o| DIETARY_PROFILES : "persona"
  DIETARY_PROFILES ||--o{ DIETARY_RESTRICTIONS : has
  ALLERGENS ||--o{ DIETARY_RESTRICTIONS : refers

  RECIPES ||--o{ RECIPE_INGREDIENTS : has
  INGREDIENTS ||--o{ RECIPE_INGREDIENTS : used_in
  INGREDIENTS ||--o{ INGREDIENT_ALLERGENS : declares
  ALLERGENS ||--o{ INGREDIENT_ALLERGENS : in

  MEAL_PLANS ||--o{ MEAL_PLAN_ITEMS : contains
  RECIPES ||--o{ MEAL_PLAN_ITEMS : scheduled
  MEAL_PLANS ||--o{ MEAL_PLAN_DINERS : for

  SHOPPING_LISTS ||--o{ SHOPPING_LIST_ITEMS : contains
  INGREDIENTS ||--o{ SHOPPING_LIST_ITEMS : may_link

  INVENTORY_LOCATIONS ||--o{ INVENTORY_ITEMS : stores
  INGREDIENTS ||--o{ INVENTORY_ITEMS : may_link
  INVENTORY_ITEMS ||--o{ INVENTORY_MOVEMENTS : logs
  MEDIA_ASSETS ||--o{ SCANS : source
  SCANS ||--o{ SCAN_DETECTIONS : yields

  MEDIA_ASSETS ||--o{ RECEIPTS : source
  RECEIPTS ||--o{ RECEIPT_LINES : has
  RECEIPTS ||--o| EXPENSES : produces
  BUDGETS ||--o{ BUDGET_CATEGORIES : has
  BUDGET_CATEGORIES ||--o{ EXPENSES : classifies

  TASKS }o--o| GOALS : contributes
  CALENDAR_EVENTS ||--o{ REMINDERS : has
  TASKS ||--o{ REMINDERS : has

  WORKOUT_PLANS ||--o{ WORKOUT_PLAN_EXERCISES : has
  EXERCISES ||--o{ WORKOUT_PLAN_EXERCISES : used_in
  WORKOUT_SESSIONS ||--o{ WORKOUT_SETS : records
  CALENDAR_EVENTS ||--o| WORKOUT_SESSIONS : schedules

  ASSISTANT_CONVERSATIONS ||--o{ ASSISTANT_MESSAGES : has
  ASSISTANT_MESSAGES ||--o{ ACTION_PROPOSALS : proposes
  ACTION_PROPOSALS ||--o{ ACTION_EXECUTIONS : executes
  DOMAIN_EVENTS ||--o{ ACTION_PROPOSALS : triggers

  PROFILES ||--o{ SUBSCRIPTIONS : holds
  HOUSEHOLDS ||--o{ SUBSCRIPTIONS : holds
  PROFILES ||--o{ AI_USAGE_RECORDS : consumes
```

## 3. Entidades por dominio

Notación: **PK** clave primaria · **FK** foránea · `?` opcional · Ámbito: P = personal, H = hogar, P/H = cualquiera, G = global (catálogo), S = sistema.

### 3.1 Identidad y hogar

| Entidad | Campos clave | Ámbito | Acceso | Retención |
|---|---|---|---|---|
| **profiles** | PK `id` (= auth user id), `display_name`, `locale`, `timezone`, `avatar_media_id?`, `onboarding_state`, `deleted_at?` | P | Solo el propio usuario; miembros de su hogar ven `display_name` y avatar. | Hasta borrado de cuenta + periodo de gracia. |
| **households** | PK `id`, `name`, `created_by` FK profiles, `default_currency`, `timezone` | H | Miembros activos. | Hasta que se elimine el hogar (owner). |
| **household_memberships** | PK `id`, FK `household_id`, FK `user_id`, `role` (`owner|admin|member`), `status` (`active|removed|left`), `joined_at`, `removed_at?` | H | Miembros ven la lista; solo owner/admin cambian roles. Único: (`household_id`,`user_id`). Índice: (`user_id`,`status`). | Conservar filas `removed` para auditoría. |
| **household_invitations** | PK `id`, FK `household_id`, `token_hash` (nunca token en claro), `email?`, `role`, `expires_at`, `used_at?`, `revoked_at?`, `created_by` | H | Owner/admin. Aceptación vía función de servidor. | 30 días tras caducidad. |
| **dependent_profiles** | PK `id`, FK `household_id`, `alias`, `age_band` (`0-2|3-5|6-9|10-12|13-15|16-17`), `managed_by` FK profiles | H | Miembros del hogar; edición owner/admin/gestor. Sin fecha de nacimiento exacta. [R] | Con el hogar. |
| **user_preferences** | PK/FK `user_id`, `ai_personalization_enabled`, `week_start`, `units` (`metric`), `quiet_hours`, `ui_prefs jsonb` | P | Propio usuario. | Con la cuenta. |
| **notification_preferences** | PK `id`, FK `user_id`, `channel` (`in_app|push|email`), `category`, `enabled`, `schedule?` | P | Propio usuario. | Con la cuenta. |
| **push_subscriptions** | PK `id`, FK `user_id`, `endpoint`, `keys` (cifradas), `platform`, `last_seen_at` | P | Propio usuario / servidor. | Eliminar al fallar entrega o 90 días inactivo. |
| **user_consents** | PK `id`, FK `user_id`, `purpose` (`health_data|ai_processing|marketing|analytics`), `granted`, `policy_version`, `granted_at`, `withdrawn_at?` | P | Propio usuario (lectura), servidor (escritura). Append-only. | Mientras exista la cuenta + plazo legal [S — revisión legal]. |

### 3.2 Alimentación

| Entidad | Campos clave | Ámbito | Notas |
|---|---|---|---|
| **dietary_profiles** | PK `id`, FK `user_id?` / FK `dependent_profile_id?` (uno), `diet_types text[]` (vegetariano, etc.), `notes?` | P (usuario) / H (dependiente) | El de un usuario adulto es **personal**; el hogar solo ve las restricciones agregadas necesarias para planificar si el usuario lo autoriza (`share_with_household`). [R] |
| **allergens** | PK `code` (catálogo: los 14 alérgenos de declaración obligatoria UE + extensibles), `name_i18n` | G | Catálogo de solo lectura. |
| **dietary_restrictions** | PK `id`, FK `dietary_profile_id`, `kind` (`allergy|intolerance|avoid|dislike`), FK `allergen_code?`, `ingredient_id?`, `free_text?`, `severity?` | hereda | **Datos de salud**: requiere consentimiento `health_data`; columna sensible, excluida de analítica y logs. `allergy` = restricción dura. |
| **ingredients** | PK `id`, `canonical_name`, `name_i18n`, `category`, `default_unit`, `density_g_per_ml?`, `unit_conversions jsonb`, `allergen_data_status` (`complete|partial|unknown`) | G (+ P/H para personalizados) | Base para consolidación de lista e inventario. |
| **ingredient_allergens** | PK (`ingredient_id`,`allergen_code`), `presence` (`contains|may_contain`) | G | `may_contain` también bloquea si la restricción es `allergy`. [R] |
| **recipes** | PK `id`, ámbito P/H/G, `title`, `servings`, `prep_min`, `cook_min`, `difficulty`, `steps jsonb`, `source` (`curated|user|ai`), `ai_generated bool`, `image_media_id?` | P/H/G | Recetas IA marcadas siempre. |
| **recipe_ingredients** | PK `id`, FK `recipe_id`, FK `ingredient_id`, `quantity numeric`, `unit`, `optional bool`, `note?` | hereda | |
| **meal_plans** | PK `id`, ámbito P/H, `name`, `start_date`, `end_date`, `status` (`draft|confirmed|archived`), `budget_amount?`, `params jsonb` (comidas, tiempo, dificultad), `version int` | P/H | `version` para control de concurrencia optimista. |
| **meal_plan_diners** | PK `id`, FK `meal_plan_id`, FK `user_id?` / FK `dependent_profile_id?` / `guest_count?` | hereda | Los invitados anónimos no tienen restricciones salvo que se indiquen. |
| **meal_plan_items** | PK `id`, FK `meal_plan_id`, `date`, `meal_slot` (`breakfast|lunch|snack|dinner`), FK `recipe_id`, `servings`, `estimated_cost?` | hereda | Índice (`meal_plan_id`,`date`). |
| **nutrition_information** | — | — | **[R] No en MVP.** Evita dar apariencia de consejo nutricional. Reconsiderar con fuente licenciada. |

### 3.3 Listas

| Entidad | Campos clave | Ámbito | Notas |
|---|---|---|---|
| **shopping_lists** (todas las listas) | PK `id`, ámbito P/H, `title`, `list_type` (enum de FR-SL-1), `status` (`active|archived`), `linked_meal_plan_id?`, `linked_budget_id?` | P/H | Una sola tabla para todos los tipos de lista; el nombre definitivo podría ser `lists`. [R] |
| **shopping_list_items** | PK `id`, FK `list_id`, `name`, FK `ingredient_id?`, `quantity?`, `unit?`, `category`, `note?`, `due_date?`, `assigned_to?` FK profiles (debe ser miembro), `completed_at?`, `completed_by?`, `origin` (`manual|meal_plan|ai|rule`), `origin_ref?`, `estimated_price?`, `position` | hereda | Regla clave: LIFE SYNC solo modifica items con `origin` ≠ `manual`. |
| **shopping_categories** | PK `id`, `code`, `name_i18n`, `sort_order`, palabras clave para autocategorización | G (+ H personalizadas) | |
| **shopping_history** | — | — | **[R] No como tabla aparte**: se deriva de items completados + recibos. Evita duplicar datos. |

### 3.4 Inventario (Scan My Home)

| Entidad | Campos clave | Ámbito | Notas |
|---|---|---|---|
| **inventory_locations** | PK `id`, ámbito P/H, `name`, `kind` (`fridge|freezer|pantry|cupboard|custom`) | P/H | |
| **inventory_items** | PK `id`, ámbito P/H, FK `location_id`, `name`, FK `ingredient_id?`, `category`, `quantity?`, `unit?`, `quantity_status`, `purchase_date?`, `expiry_date?`, `expiry_status` (`known|estimated|unknown`), `state` (`available|low|finished|expired|discarded`), `notes?`, `source`, `confidence?`, `confirmed_at`, `confirmed_by` | P/H | Nunca valores inventados: nulos + estado `unknown`. Índices: (`household_id`,`state`), (`expiry_date`) parcial donde no nulo. |
| **inventory_movements** | PK `id`, FK `inventory_item_id`, `kind` (`add|consume|adjust|expire|discard|merge`), `delta?`, `unit?`, `reason?`, `source`, `source_ref?`, `actor_user_id` | hereda | Append-only. |
| **media_assets** (sustituye a `scanned_images`) | PK `id`, ámbito P/H, `purpose` (`scan|receipt|avatar|recipe|export`), `storage_path`, `mime`, `bytes`, `sha256`, `width?`, `height?`, `exif_stripped bool`, `uploaded_by`, `delete_after?` | P/H | Fichero en bucket privado; acceso por URL firmada. Retención configurable (p. ej. borrar imagen de escaneo a los 30 días). [R] |
| **scans** | PK `id`, FK `media_id`, FK `location_id?`, `status` (`queued|processing|awaiting_review|confirmed|failed|cancelled`), `model_info jsonb`, `error_code?` | hereda | |
| **scan_detections** | PK `id`, FK `scan_id`, `proposed_name`, `proposed_category?`, `brand?`, `quantity_estimate?`, `quantity_status`, `confidence_band` (`high|medium|low`), `uncertainty_reason?`, `bbox?`, `decision` (`pending|accepted|edited|rejected`), `inventory_item_id?` | hereda | Las correcciones alimentan métricas de calidad. |

### 3.5 Recibos y finanzas

| Entidad | Campos clave | Ámbito | Notas |
|---|---|---|---|
| **receipts** | PK `id`, ámbito P/H, FK `media_id`, `status` (como scans), `merchant_name?`, `merchant_location?`, `purchase_at?`, `currency?`, `subtotal?`, `tax_total?`, `discount_total?`, `total?`, `arithmetic_check` (`ok|mismatch|insufficient`), `fingerprint`, `duplicate_of?`, `confirmed_at?`, `confirmed_by?` | P/H | Índice (`household_id`,`purchase_at`,`total`) para duplicados. |
| **receipt_lines** | PK `id`, FK `receipt_id`, `raw_text`, `name?`, `quantity?`, `unit_price?`, `line_total?`, `discount?`, `tax_rate?`, `category?`, `field_confidence jsonb`, `inventory_decision` (`pending|added|skipped`) | hereda | `raw_text` es dato no confiable (posible inyección). |
| **budgets** | PK `id`, ámbito P/H, `name`, `period` (`weekly|monthly|custom`), `start_date`, `amount`, `currency` | P/H | |
| **budget_categories** | PK `id`, FK `budget_id`, `name`, `planned_amount?`, `kind` (`food|household|personal|...`) | hereda | |
| **expenses** (= `expense_transactions`) | PK `id`, ámbito P/H, FK `budget_category_id?`, `amount`, `currency`, `occurred_at`, `merchant?`, `note?`, `source` (`manual|receipt`), FK `receipt_id?` único, `created_by` | P/H | Solo gastos **reales**. Lo previsto vive en `planned_amount` / planes. |
| **savings_goals** | PK `id`, ámbito P/H, `name`, `target_amount`, `target_date?`, `current_amount` | P/H | S/C prioridad. |

### 3.6 Organización personal

| Entidad | Campos clave | Ámbito | Notas |
|---|---|---|---|
| **tasks** | PK `id`, ámbito P/H, `title`, `notes?`, `priority` (1–4), `due_at?`, `category?`, `status` (`open|done|cancelled`), `completed_at?`, `assigned_to?`, `recurrence_rule?` (RRULE), `goal_id?`, `source` | P/H | Índices (`owner_user_id`,`status`,`due_at`), (`household_id`,`status`). |
| **calendar_events** | PK `id`, ámbito P/H, `title`, `starts_at`, `ends_at`, `all_day`, `timezone`, `location?`, `category`, `recurrence_rule?`, `kind` (`event|fixed_block|meal_prep|workout`), `linked_ref?` | P/H | Fechas en UTC + tz IANA para recurrencias (evita errores de DST). |
| **reminders** | PK `id`, FK `task_id?`/`event_id?`, `user_id`, `remind_at`, `channel`, `sent_at?`, `dedupe_key` único | P | |
| **goals** | PK `id`, owner P, `title`, `target_date?`, `status` | P | C prioridad. |

### 3.7 Fitness (post-MVP)

| Entidad | Campos clave | Ámbito |
|---|---|---|
| **exercises** | PK `id`, ámbito G/P, `name_i18n`, `muscle_groups`, `equipment`, `instructions` | G/P |
| **workout_plans** | PK `id`, owner P, `name`, `schedule jsonb` | P |
| **workout_plan_exercises** | PK `id`, FK plan, FK exercise, `order`, `sets`, `reps`, `target_weight?`, `rest_sec` | P |
| **workout_sessions** | PK `id`, owner P, FK plan?, FK `calendar_event_id?`, `status` (`scheduled|done|skipped`), `performed_at?` | P |
| **workout_sets** | PK `id`, FK session, FK exercise, `set_no`, `reps`, `weight?`, `rpe?` | P |

Siempre **personal** (no compartible en v1). [R]

### 3.8 IA y LIFE SYNC

| Entidad | Campos clave | Ámbito | Retención |
|---|---|---|---|
| **assistant_conversations** | PK `id`, owner P, `title`, `household_context_id?`, `archived` | P | Configurable por usuario; por defecto 90 días [S]. |
| **assistant_messages** | PK `id`, FK conversation, `role` (`user|assistant|tool`), `content`, `tool_calls jsonb?`, `token_in`, `token_out` | P | Igual que conversación. |
| **domain_events** (outbox) | PK `id`, `type`, `aggregate_type`, `aggregate_id`, ámbito P/H, `payload jsonb`, `causation_id?`, `correlation_id`, `occurred_at`, `processed_at?` | S | 30 días tras procesar. |
| **action_proposals** | PK `id`, ámbito P/H, `origin` (`rule|assistant`), `rule_code?`, `message_id?`, `event_id?`, `summary`, `changes jsonb` (diff tipado), `risk_level` (A0–A3), `status` (`pending|accepted|partially_accepted|rejected|expired|superseded`), `expires_at`, `idempotency_key` único | P/H | 90 días. |
| **action_executions** | PK `id`, FK proposal, `actor_user_id`, `status` (`succeeded|failed|partial|undone`), `result jsonb`, `undo_payload jsonb?`, `undo_expires_at?` | P/H | 90 días. |
| **ai_usage_records** | PK `id`, FK `user_id`, `household_id?`, `feature`, `provider`, `model`, `input_tokens`, `output_tokens`, `images`, `audio_sec`, `est_cost_micros`, `latency_ms`, `outcome` | S | 13 meses (agregar después). Sin contenido. |
| **ai_jobs** | PK `id`, `kind` (`scan|receipt|meal_plan|stt|export`), `status`, `attempts`, `last_error?`, `ref_type`, `ref_id`, `dedupe_key` único | S | 30 días. |

### 3.9 Comercial y operación

| Entidad | Campos clave | Ámbito |
|---|---|---|
| **subscriptions** | PK `id`, titular `user_id?`/`household_id?`, `plan` (`free|plus|family`), `status`, `provider` (`stripe|apple|google`), `provider_ref`, `current_period_end`, `cancel_at?` | P/H |
| **entitlements** | PK `id`, titular, `feature_code`, `limit_value?`, `period`, `source_subscription_id` | P/H |
| **plan_definitions** | PK `plan`, `features jsonb` (límites configurables sin deploy) | G |
| **audit_logs** | PK `id`, `actor_user_id?`, `actor_kind` (`user|rule|assistant|system`), `action`, `target_type`, `target_id`, ámbito, `metadata jsonb` (sin datos sensibles), `ip_hash?`, `at` | S — append-only, sin UPDATE/DELETE desde la app. |

## 4. Reglas de acceso (resumen; matriz completa en SECURITY_AND_PRIVACY.md)

```
can_read(recurso)  = recurso.owner_user_id = auth.uid()
                  OR (recurso.household_id ∈ hogares_activos(auth.uid()))
can_write(recurso) = can_read ∧ permiso_por_rol(recurso_tipo, rol)
```
`hogares_activos()` se implementa como función `SECURITY DEFINER` estable, con `search_path` fijado, que solo consulta `household_memberships WHERE status='active'`. Las políticas RLS la usan en todas las tablas con ámbito.

## 5. Decisiones de normalización

| Propuesta del brief | Decisión | Motivo |
|---|---|---|
| `allergies` + `food_preferences` | Una tabla `dietary_restrictions` con `kind` | Misma forma; `kind` distingue alergia (dura) de preferencia. |
| `scanned_images` | `media_assets` genérico + `scans` | Mismo tratamiento para recibos, avatares, exports. |
| `shopping_history` | Derivado | Evita duplicación. |
| `nutrition_information` | Fuera del MVP | Riesgo de consejo nutricional; necesita fuente licenciada. |
| `ai_action_proposals/executions` | `action_proposals/executions` compartidos por reglas e IA | Un único mecanismo de confirmación y deshacer. |

## 6. Puntos abiertos
- Conversión de unidades (g/ml/unidad) para consolidar listas: tabla de conversiones por ingrediente vs. librería. [S]
- Fuente del catálogo de ingredientes y alérgenos (curado propio vs. base abierta con licencia). [S]
- Cifrado a nivel de columna para `dietary_restrictions` (pgsodium/Vault) vs. cifrado en reposo del proveedor. [R: evaluar en Fase 02]
