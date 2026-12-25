-- DAYFLOW — esquema núcleo (Fase 04). PostgreSQL estándar, portable a Supabase.
-- Convención de ámbito: cada recurso tiene owner_user_id (personal) XOR household_id (hogar).

create schema if not exists authz;

-- ───────────────────────── Identidad y hogar ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  timezone text not null default 'Europe/Madrid',
  locale text not null default 'es-ES',
  share_diet_with_household boolean not null default false,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  currency text not null default 'EUR',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.household_memberships (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','member')),
  status text not null default 'active' check (status in ('active','removed','left')),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (household_id, user_id)
);
create index memberships_user_idx on public.household_memberships(user_id, status);

create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  token_hash text not null unique,
  role text not null default 'member' check (role in ('admin','member')),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.dependent_profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  alias text not null check (char_length(alias) between 1 and 40),
  age_band text not null check (age_band in ('0-2','3-5','6-9','10-12','13-15','16-17')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('health_data','ai_processing','analytics')),
  granted boolean not null,
  policy_version text not null,
  created_at timestamptz not null default now()
);
create index consents_user_idx on public.user_consents(user_id, purpose, created_at desc);

-- ───────────────────────── Alimentación ─────────────────────────
create table public.allergens (
  code text primary key,
  name_es text not null
);

create table public.dietary_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  dependent_id uuid references public.dependent_profiles(id) on delete cascade,
  kind text not null check (kind in ('allergy','intolerance','avoid','dislike')),
  allergen_code text references public.allergens(code),
  label text not null check (char_length(label) between 1 and 60),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (dependent_id is null))
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null,
  default_unit text not null check (default_unit in ('g','ml','ud')),
  allergen_data_status text not null default 'complete' check (allergen_data_status in ('complete','partial','unknown')),
  est_price_minor_per_unit numeric                       -- precio estimado por g/ml/ud, en céntimos
);

create table public.ingredient_allergens (
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  allergen_code text not null references public.allergens(code),
  presence text not null check (presence in ('contains','may_contain')),
  primary key (ingredient_id, allergen_code)
);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  is_curated boolean not null default false,
  title text not null check (char_length(title) between 1 and 100),
  servings int not null check (servings between 1 and 50),
  prep_min int not null check (prep_min between 0 and 600),
  difficulty text not null default 'easy' check (difficulty in ('easy','medium','hard')),
  meal_types text[] not null default '{lunch,dinner}',
  steps text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((is_curated and owner_user_id is null and household_id is null)
      or (not is_curated and ((owner_user_id is null) <> (household_id is null))))
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('g','ml','ud'))
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients(recipe_id);

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  start_date date not null,
  days int not null check (days between 1 and 14),
  adults int not null default 2 check (adults between 0 and 20),
  children int not null default 0 check (children between 0 and 20),
  budget_minor int check (budget_minor >= 0),
  status text not null default 'draft' check (status in ('draft','confirmed','archived')),
  version int not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);

create table public.meal_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  date date not null,
  slot text not null check (slot in ('breakfast','lunch','snack','dinner')),
  recipe_id uuid not null references public.recipes(id),
  servings numeric not null check (servings > 0),
  created_at timestamptz not null default now(),
  unique (plan_id, date, slot)
);

-- ───────────────────────── Listas ─────────────────────────
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  list_type text not null default 'grocery' check (list_type in
    ('grocery','pharmacy','household','cleaning','travel','packing','study','work','errands','personal','event','custom')),
  status text not null default 'active' check (status in ('active','archived')),
  linked_plan_id uuid references public.meal_plans(id) on delete set null,
  version int not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  ingredient_id uuid references public.ingredients(id),
  quantity numeric check (quantity > 0),
  unit text,
  category text not null default 'other',
  note text check (char_length(note) <= 200),
  assigned_to uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  origin text not null default 'manual' check (origin in ('manual','meal_plan','rule','ai')),
  origin_ref uuid,
  estimated_price_minor int,
  position int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index list_items_list_idx on public.list_items(list_id, completed_at);

-- ───────────────────────── Inventario ─────────────────────────
create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null check (kind in ('fridge','freezer','pantry','cupboard','custom')),
  created_by uuid references auth.users(id) on delete set null,
  check ((owner_user_id is null) <> (household_id is null))
);

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  location_id uuid references public.inventory_locations(id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  ingredient_id uuid references public.ingredients(id),
  category text not null default 'other',
  quantity numeric check (quantity >= 0),
  unit text check (unit in ('g','ml','ud')),
  quantity_status text not null default 'unknown' check (quantity_status in ('confirmed','estimated','unknown')),
  expiry_date date,
  expiry_status text not null default 'unknown' check (expiry_status in ('known','estimated','unknown')),
  state text not null default 'available' check (state in ('available','low','finished','discarded')),
  notes text check (char_length(notes) <= 200),
  source text not null default 'manual' check (source in ('manual','scan','receipt','list','ai')),
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null)),
  check ((quantity is null) = (quantity_status = 'unknown'))
);
create index inventory_scope_idx on public.inventory_items(household_id, state);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  kind text not null check (kind in ('add','consume','adjust','discard')),
  delta numeric,
  unit text,
  source text not null default 'manual',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Planificador ─────────────────────────
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  notes text check (char_length(notes) <= 1000),
  priority int not null default 3 check (priority between 1 and 4),
  due_date date,
  category text,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  completed_at timestamptz,
  assigned_to uuid references auth.users(id) on delete set null,
  source text not null default 'manual',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);
create index tasks_owner_idx on public.tasks(owner_user_id, status, due_date);
create index tasks_household_idx on public.tasks(household_id, status, due_date);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  kind text not null default 'event' check (kind in ('event','fixed_block','meal_prep','workout')),
  location text check (char_length(location) <= 120),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null)),
  check (ends_at > starts_at)
);
create index events_time_idx on public.calendar_events(starts_at);

-- ───────────────────────── Presupuesto ─────────────────────────
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  period text not null check (period in ('weekly','monthly')),
  category text not null default 'food',
  amount_minor int not null check (amount_minor >= 0),
  currency text not null default 'EUR',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  amount_minor int not null check (amount_minor > 0),
  currency text not null default 'EUR',
  category text not null default 'food',
  occurred_on date not null,
  merchant text check (char_length(merchant) <= 80),
  note text check (char_length(note) <= 200),
  source text not null default 'manual' check (source in ('manual','receipt')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);
create index expenses_scope_idx on public.expenses(household_id, occurred_on);

-- ───────────────────────── LIFE SYNC + auditoría ─────────────────────────
create table public.domain_events (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  payload jsonb not null default '{}',
  causation_id uuid,
  depth int not null default 0,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_kind text not null default 'user' check (actor_kind in ('user','rule','assistant','system')),
  occurred_at timestamptz not null default now(),
  processed_at timestamptz
);
create index domain_events_pending_idx on public.domain_events(occurred_at) where processed_at is null;

create table public.processed_events (
  rule_code text not null,
  event_id uuid not null references public.domain_events(id) on delete cascade,
  processed_at timestamptz not null default now(),
  primary key (rule_code, event_id)
);

create table public.action_proposals (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  origin text not null default 'rule' check (origin in ('rule','assistant')),
  rule_code text,
  event_id uuid references public.domain_events(id) on delete set null,
  summary text not null,
  changes jsonb not null,
  risk text not null check (risk in ('A0','A1','A2','A3')),
  status text not null default 'pending' check (status in
    ('pending','auto_applied','accepted','partially_accepted','rejected','superseded','undone')),
  idempotency_key text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  check ((owner_user_id is null) <> (household_id is null))
);
create index proposals_pending_idx on public.action_proposals(status, created_at desc);

create table public.action_executions (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.action_proposals(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  status text not null check (status in ('succeeded','failed','partial','undone')),
  result jsonb not null default '{}',
  undo_payload jsonb,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigserial primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_kind text not null default 'user',
  action text not null,
  target_type text,
  target_id uuid,
  household_id uuid references public.households(id) on delete cascade,
  metadata jsonb not null default '{}',
  at timestamptz not null default now()
);
create index audit_household_idx on public.audit_logs(household_id, at desc);
