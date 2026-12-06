-- Alltagsnutzung: Training pausieren, Trainingstage überspringen/verschieben,
-- gespeicherte Mahlzeiten und Rezepte mit Nährwert-Snapshots.
-- Nur additive Änderungen: keine Daten werden gelöscht oder umgeschrieben.

-- ───────────── Training pausieren ─────────────
alter table public.workout_sessions
  add column paused_seconds int not null default 0 check (paused_seconds between 0 and 86400),
  add column paused_at timestamptz;
comment on column public.workout_sessions.paused_seconds is
  'Summe der abgeschlossenen Trainingspausen in Sekunden. Dauer = Ende - Beginn - paused_seconds.';
comment on column public.workout_sessions.paused_at is 'Beginn der laufenden Trainingspause (null = läuft).';

-- ───────────── Trainingstage dieser Woche überspringen oder verschieben ─────────────
create table public.training_day_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  training_day_id uuid not null references public.training_days(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  action text not null check (action in ('skip','move')),
  moved_to date,
  created_at timestamptz not null default now(),
  unique (training_day_id, week_start),
  check ((action = 'move') = (moved_to is not null)),
  check (moved_to is null or (moved_to >= week_start and moved_to < week_start + 7))
);
create index training_day_overrides_user_week on public.training_day_overrides(user_id, week_start);
alter table public.training_day_overrides enable row level security;
create policy "own rows" on public.training_day_overrides for all to authenticated
  using (user_id = (select auth.uid())) with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.training_days d where d.id = training_day_id and d.user_id = (select auth.uid()))
  );

-- ───────────── Gespeicherte Mahlzeiten und Rezepte: Snapshots statt Pflicht-Verweis ─────────────
-- Einträge bleiben unverändert, auch wenn sich das Lebensmittel später ändert oder gelöscht wird.
alter table public.meals
  add column default_slot text check (default_slot in ('breakfast','lunch','dinner','snack','custom')),
  add column updated_at timestamptz not null default now(),
  add constraint meals_name_len check (char_length(name) between 1 and 80);
create trigger meals_updated before update on public.meals for each row execute function public.set_updated_at();

alter table public.recipes
  add column updated_at timestamptz not null default now(),
  add constraint recipes_name_len check (char_length(name) between 1 and 80);
create trigger recipes_updated before update on public.recipes for each row execute function public.set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['meal_items','recipe_ingredients'] loop
    execute format('alter table public.%I alter column food_id drop not null', t);
    execute format('alter table public.%I alter column amount_g drop not null', t);
    execute format($f$alter table public.%I
      add column position int not null default 0,
      add column name_snapshot text check (char_length(name_snapshot) <= 200),
      add column quantity numeric(7,2) check (quantity > 0),
      add column portion_label text check (char_length(portion_label) <= 80),
      add column kcal numeric(7,1) check (kcal >= 0),
      add column protein_g numeric(6,2) check (protein_g >= 0),
      add column carbs_g numeric(6,2) check (carbs_g >= 0),
      add column fat_g numeric(6,2) check (fat_g >= 0),
      add column fiber_g numeric(6,2) check (fiber_g >= 0),
      add check (food_id is not null or name_snapshot is not null)$f$, t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_food_id_fkey');
    execute format('alter table public.%I add constraint %I foreign key (food_id) references public.foods(id) on delete set null', t, t || '_food_id_fkey');
  end loop;
end $$;
create index meal_items_meal on public.meal_items(meal_id, position);
create index recipe_ingredients_recipe on public.recipe_ingredients(recipe_id, position);

/*
 * Speichert eine Mahlzeit oder ein Rezept samt Bestandteilen in einer Transaktion.
 * security invoker: RLS gilt. Bestandteile werden vollständig ersetzt (Bearbeiten).
 * p: { kind: 'meal'|'recipe', id, name, slot?, servings?, instructions?, items: [{ foodId, name, amountG, quantity, portionLabel, kcal, proteinG, carbsG, fatG, fiberG }] }
 */
create or replace function public.save_food_collection(p jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_kind text := p->>'kind';
  v_id uuid := (p->>'id')::uuid;
  v_item jsonb;
  v_pos int := 0;
  v_rows int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) not between 1 and 40 then raise exception 'invalid_items'; end if;

  if v_kind = 'meal' then
    insert into public.meals as m (id, user_id, name, default_slot)
    values (v_id, v_uid, p->>'name', p->>'slot')
    on conflict (id) do update set name = excluded.name, default_slot = excluded.default_slot
    where m.user_id = v_uid;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'forbidden'; end if;
    delete from public.meal_items where meal_id = v_id;
  elsif v_kind = 'recipe' then
    insert into public.recipes as r (id, user_id, name, servings, instructions)
    values (v_id, v_uid, p->>'name', (p->>'servings')::numeric, nullif(left(p->>'instructions', 4000), ''))
    on conflict (id) do update set name = excluded.name, servings = excluded.servings, instructions = excluded.instructions
    where r.user_id = v_uid;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'forbidden'; end if;
    delete from public.recipe_ingredients where recipe_id = v_id;
  else
    raise exception 'invalid_kind';
  end if;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_pos := v_pos + 1;
    if v_kind = 'meal' then
      insert into public.meal_items (meal_id, user_id, position, food_id, name_snapshot, amount_g, quantity, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g)
      values (v_id, v_uid, v_pos, (v_item->>'foodId')::uuid, v_item->>'name', (v_item->>'amountG')::numeric, (v_item->>'quantity')::numeric,
        v_item->>'portionLabel', (v_item->>'kcal')::numeric, (v_item->>'proteinG')::numeric, (v_item->>'carbsG')::numeric,
        (v_item->>'fatG')::numeric, (v_item->>'fiberG')::numeric);
    else
      insert into public.recipe_ingredients (recipe_id, user_id, position, food_id, name_snapshot, amount_g, quantity, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g)
      values (v_id, v_uid, v_pos, (v_item->>'foodId')::uuid, v_item->>'name', (v_item->>'amountG')::numeric, (v_item->>'quantity')::numeric,
        v_item->>'portionLabel', (v_item->>'kcal')::numeric, (v_item->>'proteinG')::numeric, (v_item->>'carbsG')::numeric,
        (v_item->>'fatG')::numeric, (v_item->>'fiberG')::numeric);
    end if;
  end loop;
  return v_id;
end $$;
revoke all on function public.save_food_collection(jsonb) from public, anon;
grant execute on function public.save_food_collection(jsonb) to authenticated;

-- ───────────── sync_workout: Pausenzeit mit übertragen ─────────────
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
      skipped, notes, plan_snapshot, client_updated_at, deleted_at)
    values ((v_ex->>'id')::uuid, v_id, v_uid, v_pos, v_ex->>'exerciseId', (v_ex->>'plannedExerciseId')::uuid,
      coalesce((v_ex->>'skipped')::boolean, false), nullif(left(v_ex->>'notes', 1000), ''), v_ex->'plan', v_updated, null)
    on conflict (id) do update set
      position = excluded.position, exercise_id = excluded.exercise_id, skipped = excluded.skipped,
      notes = excluded.notes, plan_snapshot = excluded.plan_snapshot,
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
