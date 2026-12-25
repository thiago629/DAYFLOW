-- DAYFLOW — Fase 06: verificación de email y recuperación de contraseña, marcas de cambio
-- para actualización en vivo entre dispositivos, y avisos (recordatorios) dentro de la app.

-- ───────────── Email: verificación y recuperación ─────────────
alter table auth.users add column if not exists email_verified_at timestamptz;

create table auth.email_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('verify','reset')),
  token_hash text not null unique,              -- solo el hash; el token en claro va en el email
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_tokens_user_idx on auth.email_tokens(user_id, kind, created_at desc);

-- Buzón de desarrollo: SOLO se usa cuando no hay proveedor de email configurado y el modo
-- desarrollo de correo está activo. En producción con proveedor nunca se guarda el cuerpo.
create table auth.dev_mailbox (
  id bigserial primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);
-- auth.* no es accesible para el rol authenticated (solo el servidor con asSystem).

-- ───────────── Marcas de cambio (tiempo real por sondeo) ─────────────
create table public.change_marks (
  scope_key text primary key,                   -- 'u:<user_id>' o 'h:<household_id>'
  changed_at timestamptz not null default now()
);
alter table public.change_marks enable row level security;
alter table public.change_marks force row level security;
grant select on public.change_marks to authenticated;
create policy change_marks_select on public.change_marks for select to authenticated using (
  scope_key = 'u:' || (select auth.uid())::text
  or scope_key in (select 'h:' || h::text from authz.active_household_ids() h));

create or replace function authz.touch_scope(p_owner uuid, p_household uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.change_marks(scope_key, changed_at)
  select k, clock_timestamp() from (values
    (case when p_owner is not null then 'u:' || p_owner::text end),
    (case when p_household is not null then 'h:' || p_household::text end)) v(k)
  where k is not null
  on conflict (scope_key) do update set changed_at = excluded.changed_at
$$;

-- Tablas con ámbito propio (owner_user_id / household_id)
create or replace function authz.mark_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  perform authz.touch_scope(r.owner_user_id, r.household_id);
  return null;
end $$;

-- Tablas hijas: el ámbito se toma del padre (tg_argv[0] = tabla padre, tg_argv[1] = columna FK)
create or replace function authz.mark_changed_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_parent_id uuid; v_owner uuid; v_household uuid;
begin
  v_parent_id := (to_jsonb(case when tg_op = 'DELETE' then old else new end) ->> tg_argv[1])::uuid;
  execute format('select owner_user_id, household_id from public.%I where id = $1', tg_argv[0])
    into v_owner, v_household using v_parent_id;
  perform authz.touch_scope(v_owner, v_household);
  return null;
end $$;

create or replace function authz.mark_changed_owner_only() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  perform authz.touch_scope(r.owner_user_id, null);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['tasks','calendar_events','lists','inventory_items','meal_plans','budgets','expenses','action_proposals'] loop
    execute format('create trigger %1$s_mark after insert or update or delete on public.%1$I for each row execute function authz.mark_changed()', t);
  end loop;
end $$;
create trigger list_items_mark after insert or update or delete on public.list_items
  for each row execute function authz.mark_changed_child('lists', 'list_id');
create trigger meal_plan_items_mark after insert or update or delete on public.meal_plan_items
  for each row execute function authz.mark_changed_child('meal_plans', 'plan_id');
create trigger workout_sessions_mark after insert or update or delete on public.workout_sessions
  for each row execute function authz.mark_changed_owner_only();

-- ───────────── Avisos dentro de la app ─────────────
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('task_due','event_soon','expiring','workout_today','proposal')),
  title text not null check (char_length(title) between 1 and 160),
  link text check (link like '/%'),
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications(user_id, read_at, created_at desc);
alter table public.notifications enable row level security;
alter table public.notifications force row level security;
grant select, insert, update, delete on public.notifications to authenticated;
create policy notifications_own on public.notifications for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Las funciones de marcas solo se ejecutan desde triggers.
revoke all on function authz.touch_scope(uuid, uuid) from public, authenticated;
