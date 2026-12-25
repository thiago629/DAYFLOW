-- Fase 07: campañas de QR (agregadas, sin datos personales) y suscripciones Web Push.

-- Contadores diarios por campaña. Nunca se guarda IP, user-agent ni identificador de persona.
create table public.campaign_stats (
  day date not null default current_date,
  source text not null default '',
  medium text not null default '',
  campaign text not null default '',
  content text not null default '',
  visits int not null default 0,
  signups int not null default 0,
  primary key (day, source, medium, campaign, content)
);
alter table public.campaign_stats enable row level security;
alter table public.campaign_stats force row level security;
revoke all on public.campaign_stats from authenticated;  -- solo el servidor (sistema)

-- Campañas de QR definidas por administradores.
create table public.qr_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  name text not null check (length(name) between 1 and 80),
  destination text not null check (destination in ('/download', '/register', '/login')),
  utm_source text not null check (utm_source ~ '^[a-z0-9_-]{1,40}$'),
  utm_medium text not null check (utm_medium ~ '^[a-z0-9_-]{1,40}$'),
  utm_campaign text not null check (utm_campaign ~ '^[a-z0-9_-]{1,40}$'),
  utm_content text check (utm_content ~ '^[a-z0-9_-]{1,40}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.qr_campaigns enable row level security;
alter table public.qr_campaigns force row level security;
revoke all on public.qr_campaigns from authenticated;  -- gestionado por el servidor tras comprobar admin

-- Suscripciones Web Push (una por navegador/dispositivo del usuario).
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;
grant select, insert, delete on public.push_subscriptions to authenticated;
create policy push_own_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_own_insert on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
create policy push_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- Avisos ya enviados por push (evita duplicados).
alter table public.notifications add column pushed_at timestamptz;
