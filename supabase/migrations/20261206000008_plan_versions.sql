-- Plan weiterentwickeln: neue Planversionen aus Trainingsänderungen und Fortführung von
-- Trainingstagen über Versionen/Pläne hinweg. Erledigte Einheiten werden beim Lesen dem
-- fortführenden Tag zugeordnet; Überspringen/Verschieben der laufenden Woche wird kopiert.
-- Nur additive Änderungen.

alter table public.training_days
  add column continues_day_id uuid references public.training_days(id) on delete set null;
comment on column public.training_days.continues_day_id is 'Trainingstag der vorherigen Planversion bzw. des vorherigen Plans, den dieser Tag fortführt.';
create index training_days_continues on public.training_days(continues_day_id) where continues_day_id is not null;

-- Interne Hilfe: übernimmt nur eigene Tage als Vorgänger.
create or replace function public.own_day_or_null(p_day uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
  select id from public.training_days where id = p_day and user_id = auth.uid()
$$;
revoke all on function public.own_day_or_null(uuid) from public, anon;
grant execute on function public.own_day_or_null(uuid) to authenticated;

-- Legt Tage und Übungen einer Version an (gemeinsam für neue Pläne und neue Versionen).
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
    -- Überspringen/Verschieben der laufenden Woche wandert mit dem fortgeführten Tag.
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
        target_rir, rest_seconds, warmup_sets, superset_group, notes
      ) values (
        v_day, v_uid, e_pos, e->>'exerciseId', e->>'targetMuscle', coalesce((e->>'isPriority')::boolean, false),
        (e->>'sets')::int, (e->>'repMin')::int, (e->>'repMax')::int, (e->>'targetRir')::numeric,
        coalesce((e->>'restSeconds')::int, 120), coalesce((e->>'warmupSets')::int, 0),
        nullif(left(e->>'supersetGroup', 64), ''), e->>'notes'
      );
      e_pos := e_pos + 1;
    end loop;
    d_pos := d_pos + 1;
  end loop;
end $$;
revoke all on function public.insert_plan_days(uuid, jsonb) from public, anon;
grant execute on function public.insert_plan_days(uuid, jsonb) to authenticated;

-- create_training_plan: unverändertes Verhalten, zusätzlich continuesDayId je Tag.
create or replace function public.create_training_plan(
  p_name text,
  p_source text,
  p_activate boolean,
  p_version jsonb,
  p_days jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_plan uuid;
  v_version uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) = 0 then raise exception 'no_days'; end if;

  if p_activate then
    update public.training_plans set is_active = false where user_id = v_uid and is_active;
  end if;

  insert into public.training_plans (user_id, name, source, is_active, current_version)
  values (v_uid, p_name, p_source, p_activate, 1)
  returning id into v_plan;

  insert into public.training_plan_versions (plan_id, user_id, version, split, style, engine_version, generator_input, rationale, volume, issues, created_by, change_note)
  values (
    v_plan, v_uid, 1,
    p_version->>'split', p_version->>'style', p_version->>'engine_version',
    p_version->'generator_input', coalesce(p_version->'rationale', '[]'), p_version->'volume', coalesce(p_version->'issues', '[]'),
    coalesce(p_version->>'created_by', 'user'), p_version->>'change_note'
  ) returning id into v_version;

  perform public.insert_plan_days(v_version, p_days);
  return v_plan;
end $$;
revoke all on function public.create_training_plan(text, text, boolean, jsonb, jsonb) from public, anon;
grant execute on function public.create_training_plan(text, text, boolean, jsonb, jsonb) to authenticated;

-- Neue Version eines eigenen Plans. p_expected_version schützt vor parallelen Änderungen.
-- Aufteilung, Stil und Begründung werden aus der bisherigen Version übernommen.
create or replace function public.create_plan_version(
  p_plan_id uuid,
  p_expected_version int,
  p_version jsonb,
  p_days jsonb
) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_current int;
  v_prev record;
  v_version uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) = 0 then raise exception 'no_days'; end if;

  select current_version into v_current from public.training_plans where id = p_plan_id and user_id = v_uid for update;
  if not found then raise exception 'forbidden'; end if;
  if v_current <> p_expected_version then raise exception 'version_conflict'; end if;

  select split, style, engine_version, generator_input, rationale into v_prev
    from public.training_plan_versions where plan_id = p_plan_id and version = v_current;

  insert into public.training_plan_versions (plan_id, user_id, version, split, style, engine_version, generator_input, rationale, volume, issues, created_by, change_note)
  values (p_plan_id, v_uid, v_current + 1, v_prev.split, v_prev.style, v_prev.engine_version, v_prev.generator_input,
    coalesce(v_prev.rationale, '[]'), p_version->'volume', coalesce(p_version->'issues', '[]'), 'user', left(p_version->>'change_note', 500))
  returning id into v_version;

  perform public.insert_plan_days(v_version, p_days);
  update public.training_plans set current_version = v_current + 1 where id = p_plan_id;
  return v_current + 1;
end $$;
revoke all on function public.create_plan_version(uuid, int, jsonb, jsonb) from public, anon;
grant execute on function public.create_plan_version(uuid, int, jsonb, jsonb) to authenticated;
