-- Plan-Import und Plan-Freigabe. Nur additive Änderungen.
-- 1. insert_plan_days übernimmt zusätzlich Startgewicht und Satzstil (Import).
-- 2. plan_imports: Importprotokoll (Idempotenz, Erkennung doppelter Importe).
-- 3. plan_shares: widerrufbare Freigabelinks mit Snapshot ohne persönliche Daten.
-- 4. activate_training_plan: gespeicherten Plan aktivieren.

-- ───────────── 1. Tage/Übungen anlegen (wie 0008, plus start_weight_kg/set_style) ─────────────
create or replace function public.insert_plan_days(p_version uuid, p_days jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_day uuid;
  d jsonb;
  e jsonb;
  d_pos int := 0;
  e_pos int;
begin
  for d in select * from jsonb_array_elements(p_days) loop
    insert into public.training_days (plan_version_id, user_id, position, name, kind, weekday, notes, continues_day_id)
    values (p_version, v_uid, d_pos, d->>'name', d->>'kind', (d->>'weekday')::int, d->>'notes',
      public.own_day_or_null((d->>'continuesDayId')::uuid))
    returning id into v_day;
    insert into public.training_day_overrides (user_id, training_day_id, week_start, action, moved_to)
      select v_uid, v_day, o.week_start, o.action, o.moved_to
      from public.training_day_overrides o
      join public.training_days td on td.id = o.training_day_id
      where td.id = (d->>'continuesDayId')::uuid and td.user_id = v_uid and o.week_start >= current_date - 13
    on conflict (training_day_id, week_start) do nothing;
    e_pos := 0;
    for e in select * from jsonb_array_elements(coalesce(d->'exercises', '[]')) loop
      insert into public.planned_exercises (
        training_day_id, user_id, position, exercise_id, target_muscle, is_priority, sets, rep_min, rep_max,
        target_rir, rest_seconds, warmup_sets, superset_group, notes, start_weight_kg, set_style
      ) values (
        v_day, v_uid, e_pos, e->>'exerciseId', e->>'targetMuscle', coalesce((e->>'isPriority')::boolean, false),
        (e->>'sets')::int, (e->>'repMin')::int, (e->>'repMax')::int, (e->>'targetRir')::numeric,
        coalesce((e->>'restSeconds')::int, 120), coalesce((e->>'warmupSets')::int, 0),
        nullif(left(e->>'supersetGroup', 64), ''), left(e->>'notes', 500),
        (e->>'startWeightKg')::numeric, coalesce(nullif(e->>'setStyle', ''), 'straight')
      );
      e_pos := e_pos + 1;
    end loop;
    d_pos := d_pos + 1;
  end loop;
end $$;
revoke all on function public.insert_plan_days(uuid, jsonb) from public, anon;
grant execute on function public.insert_plan_days(uuid, jsonb) to authenticated;

alter table public.planned_exercises
  add constraint planned_exercises_start_weight_range check (start_weight_kg is null or start_weight_kg between 0 and 1000) not valid;

-- ───────────── 2. Importprotokoll ─────────────
create table public.plan_imports (
  id uuid primary key, -- clientseitig erzeugt: wiederholtes Absenden legt keinen zweiten Plan an
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid not null references public.training_plans(id) on delete cascade,
  source text not null check (char_length(source) <= 40),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index plan_imports_user_hash on public.plan_imports(user_id, content_hash);
alter table public.plan_imports enable row level security;
create policy "select own" on public.plan_imports for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own" on public.plan_imports for insert to authenticated with check (user_id = (select auth.uid()));
revoke update, delete on public.plan_imports from authenticated, anon;

-- Import in einer Transaktion: Plan + Protokoll. Gleicher Inhalt wird gemeldet statt doppelt angelegt
-- (außer p_force). Bereits verarbeitete Import-ID liefert den vorhandenen Plan zurück.
create or replace function public.import_training_plan(
  p_import_id uuid,
  p_content_hash text,
  p_source text,
  p_plan_source text,
  p_name text,
  p_activate boolean,
  p_force boolean,
  p_version jsonb,
  p_days jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_plan uuid;
  v_dup record;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_plan_source not in ('imported', 'shared') then raise exception 'invalid_source'; end if;

  select plan_id into v_plan from public.plan_imports where id = p_import_id and user_id = v_uid;
  if found then return jsonb_build_object('plan_id', v_plan, 'replayed', true); end if;

  if not p_force then
    select i.plan_id, i.created_at, p.name into v_dup
      from public.plan_imports i join public.training_plans p on p.id = i.plan_id
      where i.user_id = v_uid and i.content_hash = p_content_hash
      order by i.created_at desc limit 1;
    if found then
      return jsonb_build_object('duplicate', jsonb_build_object('plan_id', v_dup.plan_id, 'name', v_dup.name, 'created_at', v_dup.created_at));
    end if;
  end if;

  v_plan := public.create_training_plan(p_name, p_plan_source, p_activate, p_version, p_days);
  insert into public.plan_imports (id, user_id, plan_id, source, content_hash) values (p_import_id, v_uid, v_plan, p_source, p_content_hash);
  return jsonb_build_object('plan_id', v_plan);
end $$;
revoke all on function public.import_training_plan(uuid, text, text, text, text, boolean, boolean, jsonb, jsonb) from public, anon;
grant execute on function public.import_training_plan(uuid, text, text, text, text, boolean, boolean, jsonb, jsonb) to authenticated;

-- ───────────── 3. Freigaben ─────────────
create table public.plan_shares (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid not null references public.training_plans(id) on delete cascade,
  plan_version int not null,
  include_notes boolean not null default false,
  snapshot jsonb not null check (pg_column_size(snapshot) < 200000),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index plan_shares_user on public.plan_shares(user_id, created_at desc);
alter table public.plan_shares enable row level security;
create policy "select own" on public.plan_shares for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own" on public.plan_shares for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update own" on public.plan_shares for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Nur Widerruf ist änderbar; Inhalt und Token bleiben fest.
revoke update on public.plan_shares from authenticated, anon;
grant update (revoked_at) on public.plan_shares to authenticated;
revoke delete on public.plan_shares from authenticated, anon;

-- Freigabe erstellen: Snapshot wird hier aus dem eigenen Plan gebaut (RLS) und enthält nur den
-- Trainingsplan: keine Startgewichte, keine Trainingshistorie, Notizen nur auf Wunsch.
create or replace function public.create_plan_share(p_plan_id uuid, p_include_notes boolean)
returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_plan record;
  v_snapshot jsonb;
  v_token text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select id, name, current_version into v_plan from public.training_plans where id = p_plan_id and user_id = v_uid;
  if not found then raise exception 'forbidden'; end if;
  if (select count(*) from public.plan_shares where user_id = v_uid and revoked_at is null) >= 20 then raise exception 'too_many_shares'; end if;

  select jsonb_build_object(
    'format', 'spotter-plan',
    'version', 1,
    'name', v_plan.name,
    'days', coalesce(jsonb_agg(jsonb_build_object(
      'name', td.name,
      'weekday', td.weekday,
      'exercises', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'exerciseId', pe.exercise_id,
          'sets', pe.sets,
          'repMin', pe.rep_min,
          'repMax', pe.rep_max,
          'targetRir', pe.target_rir,
          'restSeconds', pe.rest_seconds,
          'warmupSets', pe.warmup_sets,
          'supersetGroup', pe.superset_group,
          'notes', case when p_include_notes then left(pe.notes, 500) else null end
        ) order by pe.position), '[]'::jsonb)
        from public.planned_exercises pe where pe.training_day_id = td.id
      )
    ) order by td.position), '[]'::jsonb)
  ) into v_snapshot
  from public.training_plan_versions v
  join public.training_days td on td.plan_version_id = v.id
  where v.plan_id = p_plan_id and v.version = v_plan.current_version;

  v_token := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_');
  insert into public.plan_shares (token, user_id, plan_id, plan_version, include_notes, snapshot)
  values (v_token, v_uid, p_plan_id, v_plan.current_version, p_include_notes, v_snapshot);
  return v_token;
end $$;
revoke all on function public.create_plan_share(uuid, boolean) from public, anon;
grant execute on function public.create_plan_share(uuid, boolean) to authenticated;

-- Öffentliche Vorschau (auch ohne Konto): nur aktive Freigaben, nur der Snapshot.
create or replace function public.get_shared_plan(p_token text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('snapshot', s.snapshot, 'created_at', s.created_at)
  from public.plan_shares s
  where s.token = p_token and s.revoked_at is null and p_token ~ '^[A-Za-z0-9_-]{22,64}$'
$$;
revoke all on function public.get_shared_plan(text) from public;
grant execute on function public.get_shared_plan(text) to anon, authenticated;

-- ───────────── 4. Gespeicherten Plan aktivieren ─────────────
create or replace function public.activate_training_plan(p_plan_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform 1 from public.training_plans where id = p_plan_id and user_id = v_uid for update;
  if not found then raise exception 'forbidden'; end if;
  update public.training_plans set is_active = false where user_id = v_uid and is_active and id <> p_plan_id;
  update public.training_plans set is_active = true, archived_at = null where id = p_plan_id;
end $$;
revoke all on function public.activate_training_plan(uuid) from public, anon;
grant execute on function public.activate_training_plan(uuid) to authenticated;
