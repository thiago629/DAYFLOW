-- DAYFLOW — autorización en la base de datos (RLS) y operaciones privilegiadas.
-- Toda consulta de usuario se ejecuta con el rol `authenticated` y auth.uid() fijado.

-- ───────────── Funciones de autorización ─────────────
create or replace function authz.active_household_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_memberships m
  where m.user_id = auth.uid() and m.status = 'active'
$$;

create or replace function authz.household_role(h uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.household_memberships m
  where m.user_id = auth.uid() and m.household_id = h and m.status = 'active'
$$;

create or replace function authz.is_co_member(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_memberships a
    join public.household_memberships b on a.household_id = b.household_id
    where a.user_id = auth.uid() and a.status = 'active'
      and b.user_id = other and b.status = 'active')
$$;

create or replace function authz.has_consent(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.granted from public.user_consents c
    where c.user_id = auth.uid() and c.purpose = p order by c.created_at desc limit 1), false)
$$;

-- ───────────── Operaciones privilegiadas ─────────────
create or replace function public.create_household(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if char_length(coalesce(p_name,'')) not between 1 and 60 then raise exception 'VALIDATION_FAILED'; end if;
  insert into public.households(name, created_by) values (p_name, v_uid) returning id into v_id;
  insert into public.household_memberships(household_id, user_id, role) values (v_id, v_uid, 'owner');
  insert into public.inventory_locations(household_id, name, kind, created_by) values
    (v_id, 'Nevera', 'fridge', v_uid), (v_id, 'Congelador', 'freezer', v_uid), (v_id, 'Despensa', 'pantry', v_uid);
  insert into public.audit_logs(actor_user_id, action, target_type, target_id, household_id)
    values (v_uid, 'household.created', 'household', v_id, v_id);
  return v_id;
end $$;

create or replace function public.accept_invitation(p_token_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_inv public.household_invitations;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  select * into v_inv from public.household_invitations where token_hash = p_token_hash for update;
  if not found or v_inv.used_at is not null or v_inv.revoked_at is not null or v_inv.expires_at < now() then
    raise exception 'INVITATION_INVALID';
  end if;
  insert into public.household_memberships(household_id, user_id, role, status)
    values (v_inv.household_id, v_uid, v_inv.role, 'active')
    on conflict (household_id, user_id)
    do update set status = 'active', role = excluded.role, removed_at = null, joined_at = now();
  update public.household_invitations set used_at = now(), used_by = v_uid where id = v_inv.id;
  insert into public.audit_logs(actor_user_id, action, target_type, target_id, household_id)
    values (v_uid, 'household.member_joined', 'user', v_uid, v_inv.household_id);
  return v_inv.household_id;
end $$;

create or replace function public.remove_member(p_household uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_actor_role text; v_target_role text;
begin
  select role into v_actor_role from public.household_memberships
    where household_id = p_household and user_id = v_uid and status = 'active';
  select role into v_target_role from public.household_memberships
    where household_id = p_household and user_id = p_user and status = 'active';
  if v_actor_role is null or v_target_role is null then raise exception 'NOT_FOUND'; end if;
  if v_target_role = 'owner' then raise exception 'FORBIDDEN'; end if;            -- el owner transfiere antes de salir
  if p_user <> v_uid then
    if v_actor_role = 'member' then raise exception 'FORBIDDEN'; end if;
    if v_actor_role = 'admin' and v_target_role = 'admin' then raise exception 'FORBIDDEN'; end if;
  end if;
  update public.household_memberships
    set status = case when p_user = v_uid then 'left' else 'removed' end, removed_at = now()
    where household_id = p_household and user_id = p_user;
  -- Desasignar lo que tenía asignado (regla de sistema)
  update public.list_items li set assigned_to = null
    from public.lists l where li.list_id = l.id and l.household_id = p_household and li.assigned_to = p_user;
  update public.tasks set assigned_to = null where household_id = p_household and assigned_to = p_user;
  insert into public.audit_logs(actor_user_id, action, target_type, target_id, household_id)
    values (v_uid, case when p_user = v_uid then 'household.member_left' else 'household.member_removed' end,
            'user', p_user, p_household);
end $$;

create or replace function public.change_member_role(p_household uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if p_role not in ('admin','member') then raise exception 'VALIDATION_FAILED'; end if;
  if not exists (select 1 from public.household_memberships
      where household_id = p_household and user_id = v_uid and status = 'active' and role = 'owner') then
    raise exception 'FORBIDDEN';
  end if;
  if p_user = v_uid then raise exception 'FORBIDDEN'; end if;
  update public.household_memberships set role = p_role
    where household_id = p_household and user_id = p_user and status = 'active';
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into public.audit_logs(actor_user_id, action, target_type, target_id, household_id, metadata)
    values (v_uid, 'household.role_changed', 'user', p_user, p_household, jsonb_build_object('role', p_role));
end $$;

-- Datos de salud: exigir consentimiento vigente al insertar
create or replace function authz.require_health_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not authz.has_consent('health_data') then raise exception 'CONSENT_REQUIRED'; end if;
  return new;
end $$;
create trigger dietary_consent before insert on public.dietary_restrictions
  for each row execute function authz.require_health_consent();

-- ───────────── Permisos base ─────────────
grant usage on schema public, authz to authenticated;
grant execute on all functions in schema authz to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on function public.create_household(text), public.accept_invitation(text),
  public.remove_member(uuid, uuid), public.change_member_role(uuid, uuid, text) from public;
grant execute on function public.create_household(text), public.accept_invitation(text),
  public.remove_member(uuid, uuid), public.change_member_role(uuid, uuid, text) to authenticated;

-- Activar y forzar RLS en todas las tablas públicas
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ───────────── Políticas genéricas para recursos con ámbito ─────────────
do $$ declare t text; begin
  foreach t in array array['tasks','calendar_events','lists','inventory_locations','inventory_items',
                           'meal_plans','budgets','expenses'] loop
    execute format($p$create policy %1$s_select on public.%1$I for select to authenticated using (
      owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()))$p$, t);
    execute format($p$create policy %1$s_insert on public.%1$I for insert to authenticated with check (
      created_by = (select auth.uid()) and (
        (owner_user_id = (select auth.uid()) and household_id is null)
        or (owner_user_id is null and household_id in (select authz.active_household_ids()))))$p$, t);
    execute format($p$create policy %1$s_update on public.%1$I for update to authenticated
      using (owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()))
      with check (owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()))$p$, t);
    execute format($p$create policy %1$s_delete on public.%1$I for delete to authenticated using (
      owner_user_id = (select auth.uid())
      or authz.household_role(household_id) in ('owner','admin')
      or (household_id in (select authz.active_household_ids()) and created_by = (select auth.uid())))$p$, t);
  end loop;
end $$;

-- Tablas hijas: visibles/modificables si el padre lo es (la RLS del padre se aplica en la subconsulta)
create policy list_items_all on public.list_items for all to authenticated
  using (exists (select 1 from public.lists l where l.id = list_id))
  with check (exists (select 1 from public.lists l where l.id = list_id));
create policy plan_items_all on public.meal_plan_items for all to authenticated
  using (exists (select 1 from public.meal_plans p where p.id = plan_id))
  with check (exists (select 1 from public.meal_plans p where p.id = plan_id));
create policy movements_all on public.inventory_movements for all to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = item_id))
  with check (exists (select 1 from public.inventory_items i where i.id = item_id));

-- Identidad
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or authz.is_co_member(id));
create policy profiles_insert on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy households_select on public.households for select to authenticated
  using (id in (select authz.active_household_ids()));
create policy households_update on public.households for update to authenticated
  using (authz.household_role(id) in ('owner','admin'));
create policy households_delete on public.households for delete to authenticated
  using (authz.household_role(id) = 'owner');

create policy memberships_select on public.household_memberships for select to authenticated
  using (household_id in (select authz.active_household_ids()));
-- (sin políticas de insert/update/delete: solo vía funciones privilegiadas)

create policy invitations_select on public.household_invitations for select to authenticated
  using (authz.household_role(household_id) in ('owner','admin'));
create policy invitations_insert on public.household_invitations for insert to authenticated
  with check (authz.household_role(household_id) in ('owner','admin') and created_by = (select auth.uid()));
create policy invitations_update on public.household_invitations for update to authenticated
  using (authz.household_role(household_id) in ('owner','admin'));

create policy dependents_all on public.dependent_profiles for all to authenticated
  using (household_id in (select authz.active_household_ids()))
  with check (household_id in (select authz.active_household_ids()));

create policy consents_select on public.user_consents for select to authenticated using (user_id = (select auth.uid()));
create policy consents_insert on public.user_consents for insert to authenticated with check (user_id = (select auth.uid()));

-- Datos de salud
create policy diet_select on public.dietary_restrictions for select to authenticated using (
  user_id = (select auth.uid())
  or (user_id is not null and authz.is_co_member(user_id)
      and exists (select 1 from public.profiles p where p.id = user_id and p.share_diet_with_household))
  or (dependent_id is not null and exists (select 1 from public.dependent_profiles d where d.id = dependent_id)));
create policy diet_insert on public.dietary_restrictions for insert to authenticated with check (
  created_by = (select auth.uid()) and (
    user_id = (select auth.uid())
    or (dependent_id is not null and exists (select 1 from public.dependent_profiles d where d.id = dependent_id))));
create policy diet_delete on public.dietary_restrictions for delete to authenticated using (
  user_id = (select auth.uid())
  or (dependent_id is not null and exists (select 1 from public.dependent_profiles d where d.id = dependent_id)));

-- Catálogos
create policy allergens_read on public.allergens for select to authenticated using (true);
create policy ingredients_read on public.ingredients for select to authenticated using (true);
create policy ingredient_allergens_read on public.ingredient_allergens for select to authenticated using (true);

create policy recipes_select on public.recipes for select to authenticated using (
  is_curated or owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()));
create policy recipes_insert on public.recipes for insert to authenticated with check (
  not is_curated and created_by = (select auth.uid()) and (
    (owner_user_id = (select auth.uid()) and household_id is null)
    or (owner_user_id is null and household_id in (select authz.active_household_ids()))));
create policy recipes_modify on public.recipes for update to authenticated using (
  not is_curated and (owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids())));
create policy recipes_delete on public.recipes for delete to authenticated using (
  not is_curated and (owner_user_id = (select auth.uid()) or created_by = (select auth.uid())));
create policy recipe_ingredients_select on public.recipe_ingredients for select to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_id));
create policy recipe_ingredients_write on public.recipe_ingredients for insert to authenticated
  with check (exists (select 1 from public.recipes r where r.id = recipe_id and not r.is_curated));

-- LIFE SYNC
create policy events_select on public.domain_events for select to authenticated using (
  owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()));
create policy events_insert on public.domain_events for insert to authenticated with check (
  (owner_user_id = (select auth.uid()) and household_id is null)
  or (owner_user_id is null and household_id in (select authz.active_household_ids())));
create policy events_update on public.domain_events for update to authenticated using (
  owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()));
create policy processed_all on public.processed_events for all to authenticated
  using (exists (select 1 from public.domain_events e where e.id = event_id))
  with check (exists (select 1 from public.domain_events e where e.id = event_id));

create policy proposals_select on public.action_proposals for select to authenticated using (
  owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()));
create policy proposals_insert on public.action_proposals for insert to authenticated with check (
  (owner_user_id = (select auth.uid()) and household_id is null)
  or (owner_user_id is null and household_id in (select authz.active_household_ids())));
create policy proposals_update on public.action_proposals for update to authenticated using (
  owner_user_id = (select auth.uid()) or household_id in (select authz.active_household_ids()));
create policy executions_all on public.action_executions for all to authenticated
  using (exists (select 1 from public.action_proposals p where p.id = proposal_id))
  with check (exists (select 1 from public.action_proposals p where p.id = proposal_id));

-- Auditoría: append-only desde la app
create policy audit_insert on public.audit_logs for insert to authenticated with check (
  actor_user_id = (select auth.uid())
  and (household_id is null or household_id in (select authz.active_household_ids())));
create policy audit_select on public.audit_logs for select to authenticated using (
  actor_user_id = (select auth.uid()) or authz.household_role(household_id) in ('owner','admin'));
revoke update, delete on public.audit_logs from authenticated;
