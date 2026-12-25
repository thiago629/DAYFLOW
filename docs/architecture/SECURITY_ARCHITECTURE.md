# DAYFLOW — Security Architecture

> **Fase:** 02 · Implementación técnica de `docs/product/SECURITY_AND_PRIVACY.md` (matriz de permisos, clasificación de datos y requisitos SEC/PRIV). Aquí: cómo se aplica.

## 1. Modelo multi-tenant

- **Tenant lógico = hogar**; los recursos personales tienen tenant = usuario.
- Todas las tablas de dominio llevan `owner_user_id` **o** `household_id` (CHECK exclusivo) → ver `DATABASE_DESIGN.md §1`.
- **RLS habilitado y forzado** (`ENABLE` + `FORCE ROW LEVEL SECURITY`) en todas las tablas del esquema `public` con datos de usuario. CI falla si una tabla nueva no tiene RLS (consulta a `pg_tables`/`pg_class.relrowsecurity`).

### 1.1 Funciones de autorización (esquema `authz`, no expuesto por la API)

```sql
-- Hogares activos del usuario actual. STABLE para que el planificador la cachee por consulta.
create function authz.active_household_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_memberships m
  where m.user_id = auth.uid() and m.status = 'active'
$$;

create function authz.household_role(h uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.household_memberships m
  where m.user_id = auth.uid() and m.household_id = h and m.status = 'active'
$$;
```

### 1.2 Patrón de políticas (ejemplo `shopping_lists`)

```sql
alter table public.shopping_lists enable row level security;
alter table public.shopping_lists force row level security;

create policy lists_select on public.shopping_lists for select to authenticated using (
  owner_user_id = (select auth.uid())
  or household_id in (select authz.active_household_ids())
);
create policy lists_insert on public.shopping_lists for insert to authenticated with check (
  (owner_user_id = (select auth.uid()) and household_id is null)
  or (household_id in (select authz.active_household_ids()) and owner_user_id is null)
);
create policy lists_update on public.shopping_lists for update to authenticated
  using (owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()))
  with check (owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()));
create policy lists_delete on public.shopping_lists for delete to authenticated using (
  owner_user_id = (select auth.uid())
  or authz.household_role(household_id) in ('owner','admin')
  or (household_id in (select authz.active_household_ids()) and created_by = (select auth.uid()))
);
```
Tablas hijas (items, líneas) heredan vía `exists (select 1 from padre where ...)` o duplican `household_id` desnormalizado + FK compuesta para que la política sea barata e imposible de desalinear.

### 1.3 Operaciones privilegiadas (solo funciones `SECURITY DEFINER` revisadas)
`accept_invitation(token)`, `change_member_role(household, user, role)`, `remove_member(...)`, `transfer_ownership(...)`, `delete_household(...)`. Reglas: `set search_path = ''`, validación explícita de rol del llamante, una transacción, registro en `audit_logs`, `revoke execute ... from public` y `grant` solo a `authenticated`.

### 1.4 Datos de salud
- `dietary_restrictions` en tabla propia; política adicional: solo dueño, o miembros del hogar si `dietary_profiles.share_with_household = true` (y entonces solo vía vista `household_constraints` que expone lo mínimo: alérgeno/tipo, sin notas libres).
- Insert requiere consentimiento vigente: `check (authz.has_consent('health_data'))` vía trigger.
- Excluida de logs (scrubbing en Sentry y pino), analítica y caché IA.
- Evaluar cifrado de columna (Supabase Vault/pgsodium) en F0; decisión documentada.

## 2. Autenticación
- Supabase Auth: email+contraseña (política de longitud mínima, comprobación de contraseñas filtradas si el plan lo ofrece — verificar), magic link; OAuth Google/Apple a evaluar (Apple obligatorio en iOS si se ofrece login social en app nativa — verificar en Fase 07).
- Sesión en cookies HttpOnly con `@supabase/ssr`; refresh rotativo; middleware renueva.
- Verificación de email obligatoria antes de crear/aceptar hogares.
- Rate limit y CAPTCHA en registro/login si hay abuso (Supabase lo soporta; verificar configuración).

## 3. Storage

| Bucket | Contenido | Ruta | Acceso | Límite | Retención |
|---|---|---|---|---|---|
| `scans` | fotos de nevera/despensa | `{scope}/{scopeId}/{uuid}.jpg` | privado; URL firmada 5 min | 10 MB, JPEG/PNG/WebP | 30 días tras confirmar [R] |
| `receipts` | tickets | idem | privado; URL firmada 5 min | 10 MB | mientras exista el recibo; configurable |
| `avatars` | foto de perfil | `{userId}/{uuid}.webp` | privado (miembros del hogar) | 2 MB | con la cuenta |
| `recipes` | fotos de recetas propias | idem | privado | 5 MB | con la receta |
| `exports` | ZIP de exportación | `{userId}/{uuid}.zip` | privado; URL firmada 15 min | — | 7 días |

- Subida: `POST /uploads` crea `media_assets` y devuelve URL de subida firmada para esa ruta exacta; el worker verifica firma mágica, dimensiones y re-codifica (elimina metadatos y payloads incrustados).
- Políticas de Storage replican el ámbito (`storage.foldername(name)`) con las mismas funciones `authz`.
- Nunca URLs públicas permanentes.

## 4. Seguridad web
- Cabeceras vía middleware/`next.config`: CSP con nonce (`default-src 'self'`; `connect-src` Supabase, Sentry, PostHog UE), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (cámara/micro solo `self`), `frame-ancestors 'none'`.
- CSRF: cookies `SameSite=Lax` + rutas mutantes solo POST/PATCH/DELETE con JSON + verificación de `Origin`.
- CORS: solo orígenes propios.
- Redirecciones post-login solo a rutas relativas en lista blanca.
- Sanitización de salida (React escapa por defecto; prohibido `dangerouslySetInnerHTML` sin sanitizar).

## 5. Secretos
- Service role, claves IA, VAPID privada, webhooks: solo en Vercel/Fly secrets; marcadas `server-only`.
- Escaneo de secretos: GitHub secret scanning + `gitleaks` en CI.
- Rotación documentada en `docs/operations/` (Fase 08); claves separadas por entorno.

## 6. Modelo de amenazas (componentes de alto riesgo)

| Componente | Amenaza | Control | Test |
|---|---|---|---|
| RLS | Política olvidada o laxa | RLS forzado + check en CI + pgTAP por tabla | 10 escenarios de `SECURITY_AND_PRIVACY §3.4` |
| Funciones DEFINER | Inyección de `search_path`, falta de check de rol | `search_path=''`, revisión obligatoria | pgTAP con roles distintos |
| Realtime | Ex-miembro sigue recibiendo | Canales con RLS; desconexión al expulsar | E2E específico |
| Invitaciones | Enumeración / reutilización | hash, un uso, caducidad, error uniforme | unit + E2E |
| Execution Engine | Ejecutar propuestas ajenas / doble ejecución | propuesta ligada a ámbito, `Idempotency-Key`, re-autorización al ejecutar | integración |
| IA | Inyección indirecta | tools solo lectura/propuesta, validadores, delimitación | suite de inyección (Fase 05) |
| Uploads | Ficheros maliciosos | lista blanca, firma mágica, re-codificación, límites | fixtures malformados |
| Storage | IDOR por ruta | políticas por carpeta + URLs firmadas cortas | E2E |
| Coste IA | Abuso | cuotas, rate limit, tope diario | carga controlada |

## 7. Auditoría
`audit_logs` append-only (sin UPDATE/DELETE para `authenticated`; inserción solo vía funciones/servicio). Eventos: login sospechoso, cambios de rol, invitaciones, expulsiones, borrados, exportaciones, ejecuciones de propuestas, confirmaciones de recibo, cambios de consentimiento. Retención propuesta: 13 meses [S — validar].
