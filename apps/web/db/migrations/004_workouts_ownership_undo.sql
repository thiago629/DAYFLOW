-- DAYFLOW — Fase 05: entrenamiento (siempre personal), transferencia de propiedad del hogar y deshacer de LIFE SYNC.

-- ───────────────────────── Entrenamiento ─────────────────────────
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,   -- null = catálogo curado
  is_curated boolean not null default false,
  name text not null check (char_length(name) between 1 and 80),
  muscle_group text not null check (muscle_group in ('piernas','pecho','espalda','hombros','brazos','core','cuerpo_completo','cardio','movilidad')),
  equipment text not null default 'ninguno' check (equipment in ('ninguno','mancuernas','barra','maquina','banda','kettlebell','otro')),
  kind text not null default 'strength' check (kind in ('strength','cardio','mobility')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (is_curated = (owner_user_id is null))
);

create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  notes text check (char_length(notes) <= 500),
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.workout_plan_exercises (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.workout_plans(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  position int not null default 0,
  sets int not null default 3 check (sets between 1 and 20),
  reps int not null default 10 check (reps between 1 and 100),
  target_weight_kg numeric(6,2) check (target_weight_kg is null or target_weight_kg between 0 and 1000),
  rest_sec int not null default 90 check (rest_sec between 0 and 900)
);
create index wpe_plan_idx on public.workout_plan_exercises(plan_id, position);

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid references public.workout_plans(id) on delete set null,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  scheduled_start timestamptz not null,
  duration_min int not null default 60 check (duration_min between 5 and 300),
  status text not null default 'scheduled' check (status in ('scheduled','done','skipped')),
  performed_at timestamptz,
  effort int check (effort between 1 and 10),
  notes text check (char_length(notes) <= 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index sessions_owner_idx on public.workout_sessions(owner_user_id, scheduled_start desc);

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  set_no int not null check (set_no between 1 and 50),
  reps int not null check (reps between 0 and 500),
  weight_kg numeric(6,2) check (weight_kg is null or weight_kg between 0 and 1000),
  created_at timestamptz not null default now()
);
create index sets_session_idx on public.workout_sets(session_id);

alter table public.exercises enable row level security;              alter table public.exercises force row level security;
alter table public.workout_plans enable row level security;          alter table public.workout_plans force row level security;
alter table public.workout_plan_exercises enable row level security; alter table public.workout_plan_exercises force row level security;
alter table public.workout_sessions enable row level security;       alter table public.workout_sessions force row level security;
alter table public.workout_sets enable row level security;           alter table public.workout_sets force row level security;
grant select, insert, update, delete on public.exercises, public.workout_plans, public.workout_plan_exercises,
  public.workout_sessions, public.workout_sets to authenticated;

create policy exercises_select on public.exercises for select to authenticated
  using (is_curated or owner_user_id = (select auth.uid()));
create policy exercises_insert on public.exercises for insert to authenticated
  with check (not is_curated and owner_user_id = (select auth.uid()) and created_by = (select auth.uid()));
create policy exercises_delete on public.exercises for delete to authenticated
  using (not is_curated and owner_user_id = (select auth.uid()));

-- Planes y sesiones: estrictamente personales (ni siquiera visibles para el hogar).
create policy wplans_all on public.workout_plans for all to authenticated
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid()));
create policy wsessions_all on public.workout_sessions for all to authenticated
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid())
    and (plan_id is null or exists (select 1 from public.workout_plans p where p.id = plan_id)));
create policy wpe_all on public.workout_plan_exercises for all to authenticated
  using (exists (select 1 from public.workout_plans p where p.id = plan_id))
  with check (exists (select 1 from public.workout_plans p where p.id = plan_id)
    and exists (select 1 from public.exercises e where e.id = exercise_id));
create policy wsets_all on public.workout_sets for all to authenticated
  using (exists (select 1 from public.workout_sessions s where s.id = session_id))
  with check (exists (select 1 from public.workout_sessions s where s.id = session_id)
    and exists (select 1 from public.exercises e where e.id = exercise_id));

insert into public.exercises(is_curated, name, muscle_group, equipment, kind) values
  (true, 'Sentadilla', 'piernas', 'barra', 'strength'),
  (true, 'Sentadilla goblet', 'piernas', 'kettlebell', 'strength'),
  (true, 'Zancadas', 'piernas', 'mancuernas', 'strength'),
  (true, 'Peso muerto rumano', 'piernas', 'barra', 'strength'),
  (true, 'Puente de glúteo', 'piernas', 'ninguno', 'strength'),
  (true, 'Press de banca', 'pecho', 'barra', 'strength'),
  (true, 'Flexiones', 'pecho', 'ninguno', 'strength'),
  (true, 'Press inclinado con mancuernas', 'pecho', 'mancuernas', 'strength'),
  (true, 'Dominadas', 'espalda', 'ninguno', 'strength'),
  (true, 'Remo con barra', 'espalda', 'barra', 'strength'),
  (true, 'Remo con mancuerna', 'espalda', 'mancuernas', 'strength'),
  (true, 'Jalón al pecho', 'espalda', 'maquina', 'strength'),
  (true, 'Press militar', 'hombros', 'barra', 'strength'),
  (true, 'Elevaciones laterales', 'hombros', 'mancuernas', 'strength'),
  (true, 'Curl de bíceps', 'brazos', 'mancuernas', 'strength'),
  (true, 'Fondos en banco', 'brazos', 'ninguno', 'strength'),
  (true, 'Plancha', 'core', 'ninguno', 'strength'),
  (true, 'Dead bug', 'core', 'ninguno', 'strength'),
  (true, 'Swing con kettlebell', 'cuerpo_completo', 'kettlebell', 'strength'),
  (true, 'Burpees', 'cuerpo_completo', 'ninguno', 'cardio'),
  (true, 'Carrera continua', 'cardio', 'ninguno', 'cardio'),
  (true, 'Bicicleta', 'cardio', 'otro', 'cardio'),
  (true, 'Comba', 'cardio', 'otro', 'cardio'),
  (true, 'Movilidad de cadera', 'movilidad', 'ninguno', 'mobility'),
  (true, 'Estiramiento de isquios', 'movilidad', 'ninguno', 'mobility');

-- ───────────────────────── Transferir propiedad del hogar ─────────────────────────
create or replace function public.transfer_household_ownership(p_household uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_new_owner = v_uid then raise exception 'VALIDATION_FAILED'; end if;
  if not exists (select 1 from public.household_memberships
      where household_id = p_household and user_id = v_uid and status = 'active' and role = 'owner') then
    raise exception 'FORBIDDEN';
  end if;
  update public.household_memberships set role = 'owner'
    where household_id = p_household and user_id = p_new_owner and status = 'active';
  if not found then raise exception 'NOT_FOUND'; end if;
  update public.household_memberships set role = 'admin'
    where household_id = p_household and user_id = v_uid;
  insert into public.audit_logs(actor_user_id, action, target_type, target_id, household_id)
    values (v_uid, 'household.ownership_transferred', 'user', p_new_owner, p_household);
end $$;
revoke all on function public.transfer_household_ownership(uuid, uuid) from public;
grant execute on function public.transfer_household_ownership(uuid, uuid) to authenticated;

-- ───────────────────────── Deshacer de LIFE SYNC ─────────────────────────
alter table public.action_executions add column undo_expires_at timestamptz;
