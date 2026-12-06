-- Atomare Anlage eines Trainingsplans inkl. erster Version, Tagen und Übungen.
-- security invoker: RLS gilt, der Nutzer kann nur eigene Daten anlegen.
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
  v_day uuid;
  d jsonb;
  e jsonb;
  d_pos int := 0;
  e_pos int;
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

  for d in select * from jsonb_array_elements(p_days) loop
    insert into public.training_days (plan_version_id, user_id, position, name, kind, weekday, notes)
    values (v_version, v_uid, d_pos, d->>'name', d->>'kind', (d->>'weekday')::int, d->>'notes')
    returning id into v_day;
    e_pos := 0;
    for e in select * from jsonb_array_elements(coalesce(d->'exercises', '[]')) loop
      insert into public.planned_exercises (
        training_day_id, user_id, position, exercise_id, target_muscle, is_priority, sets, rep_min, rep_max,
        target_rir, rest_seconds, warmup_sets, superset_group, notes
      ) values (
        v_day, v_uid, e_pos, e->>'exerciseId', e->>'targetMuscle', coalesce((e->>'isPriority')::boolean, false),
        (e->>'sets')::int, (e->>'repMin')::int, (e->>'repMax')::int, (e->>'targetRir')::numeric,
        coalesce((e->>'restSeconds')::int, 120), coalesce((e->>'warmupSets')::int, 0), e->>'supersetGroup', e->>'notes'
      );
      e_pos := e_pos + 1;
    end loop;
    d_pos := d_pos + 1;
  end loop;

  return v_plan;
end $$;
revoke all on function public.create_training_plan(text, text, boolean, jsonb, jsonb) from public, anon;
grant execute on function public.create_training_plan(text, text, boolean, jsonb, jsonb) to authenticated;
