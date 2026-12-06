-- Trainingsmodus: eigene Standardpause und Notiz je Übung, Supersätze im Training,
-- Check-in nach dem Training. Nur additive Änderungen.

-- ───────────── Eigene Einstellungen je Übung ─────────────
create table public.exercise_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null references public.exercises(id) on delete cascade,
  rest_seconds int check (rest_seconds between 0 and 900),
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);
create trigger exercise_preferences_updated before update on public.exercise_preferences for each row execute function public.set_updated_at();
alter table public.exercise_preferences enable row level security;
create policy "own rows" on public.exercise_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────── Check-in nach dem Training ─────────────
alter table public.workout_sessions
  add column checkin_effort smallint check (checkin_effort between 1 and 10),
  add column checkin_energy smallint check (checkin_energy between 1 and 5),
  add column checkin_discomfort text check (char_length(checkin_discomfort) <= 500),
  add column checkin_at timestamptz;
comment on column public.workout_sessions.checkin_effort is 'Empfundene Anstrengung der ganzen Einheit (Session-RPE 1–10), vom Nutzer angegeben.';
comment on column public.workout_sessions.checkin_energy is 'Energie/Tagesform nach dem Training (1 = sehr schlecht … 5 = sehr gut).';
comment on column public.workout_sessions.checkin_discomfort is 'Beschwerden oder Schmerzen in eigenen Worten (optional).';

-- ───────────── sync_workout: Supersatz-Gruppe mit übertragen ─────────────
create or replace function public.sync_workout(p jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := (p->>'id')::uuid;
  v_updated timestamptz := (p->>'updatedAt')::timestamptz;
  v_existing record;
  v_ex jsonb;
  v_set jsonb;
  v_ex_ids uuid[] := '{}';
  v_set_ids uuid[] := '{}';
  v_pos int := 0;
  v_spos int;
  v_rows int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select client_updated_at, finalized_at into v_existing from public.workout_sessions where id = v_id;
  if found then
    if v_existing.finalized_at is not null then return 'finalized'; end if;
    if v_existing.client_updated_at > v_updated then return 'stale'; end if;
  end if;

  insert into public.workout_sessions as s (id, user_id, plan_version_id, training_day_id, name, is_spontaneous, status,
    scheduled_date, started_at, finished_at, aborted_by_user, notes, paused_seconds, paused_at, client_updated_at)
  values (v_id, v_uid, (p->>'planVersionId')::uuid, (p->>'trainingDayId')::uuid, left(p->>'name', 120),
    coalesce((p->>'isSpontaneous')::boolean, false), 'in_progress', (p->>'scheduledDate')::date,
    (p->>'startedAt')::timestamptz, (p->>'finishedAt')::timestamptz, coalesce((p->>'abortedByUser')::boolean, false),
    nullif(left(p->>'notes', 2000), ''), coalesce((p->>'pausedSeconds')::int, 0), (p->>'pausedAt')::timestamptz, v_updated)
  on conflict (id) do update set
    name = excluded.name,
    finished_at = excluded.finished_at,
    aborted_by_user = excluded.aborted_by_user,
    notes = excluded.notes,
    paused_seconds = excluded.paused_seconds,
    paused_at = excluded.paused_at,
    client_updated_at = excluded.client_updated_at
  where s.user_id = v_uid and s.finalized_at is null;
  if not exists (select 1 from public.workout_sessions where id = v_id and user_id = v_uid and finalized_at is null) then
    raise exception 'forbidden';
  end if;

  for v_ex in select * from jsonb_array_elements(coalesce(p->'exercises', '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    v_ex_ids := v_ex_ids || (v_ex->>'id')::uuid;
    insert into public.workout_exercises as e (id, session_id, user_id, position, exercise_id, planned_exercise_id,
      skipped, superset_group, notes, plan_snapshot, client_updated_at, deleted_at)
    values ((v_ex->>'id')::uuid, v_id, v_uid, v_pos, v_ex->>'exerciseId', (v_ex->>'plannedExerciseId')::uuid,
      coalesce((v_ex->>'skipped')::boolean, false), nullif(left(v_ex->>'supersetGroup', 64), ''),
      nullif(left(v_ex->>'notes', 1000), ''), v_ex->'plan', v_updated, null)
    on conflict (id) do update set
      position = excluded.position, exercise_id = excluded.exercise_id, skipped = excluded.skipped,
      superset_group = excluded.superset_group, notes = excluded.notes, plan_snapshot = excluded.plan_snapshot,
      client_updated_at = excluded.client_updated_at, deleted_at = null
    where e.session_id = v_id;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'id_conflict'; end if;

    v_spos := 0;
    for v_set in select * from jsonb_array_elements(coalesce(v_ex->'sets', '[]'::jsonb)) loop
      v_spos := v_spos + 1;
      v_set_ids := v_set_ids || (v_set->>'id')::uuid;
      insert into public.workout_sets as ws (id, workout_exercise_id, user_id, position, set_type, weight_kg, reps, rir,
        completed_at, client_updated_at, deleted_at)
      values ((v_set->>'id')::uuid, (v_ex->>'id')::uuid, v_uid, v_spos, v_set->>'type', (v_set->>'weightKg')::numeric,
        (v_set->>'reps')::int, (v_set->>'rir')::numeric, (v_set->>'completedAt')::timestamptz, v_updated, null)
      on conflict (id) do update set
        workout_exercise_id = excluded.workout_exercise_id, position = excluded.position, set_type = excluded.set_type,
        weight_kg = excluded.weight_kg, reps = excluded.reps, rir = excluded.rir, completed_at = excluded.completed_at,
        client_updated_at = excluded.client_updated_at, deleted_at = null
      where ws.user_id = v_uid and ws.workout_exercise_id = (v_ex->>'id')::uuid;
      get diagnostics v_rows = row_count;
      if v_rows = 0 then raise exception 'id_conflict'; end if;
    end loop;
  end loop;

  update public.workout_exercises set deleted_at = now()
    where session_id = v_id and deleted_at is null and not (id = any(v_ex_ids));
  update public.workout_sets set deleted_at = now()
    where deleted_at is null and not (id = any(v_set_ids))
      and workout_exercise_id in (select id from public.workout_exercises where session_id = v_id);

  return 'ok';
end $$;

revoke all on function public.sync_workout(jsonb) from public, anon;
grant execute on function public.sync_workout(jsonb) to authenticated;
