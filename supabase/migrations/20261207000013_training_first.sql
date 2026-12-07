-- Training First: Satztypen Top/Back-off, eigene Gewichtsabstufung je Übung,
-- langfristige Ziele und Beta-Feedback. Nur additiv; ältere App-Stände laufen weiter.

-- ───────────── Satztypen ─────────────
-- Bisher: warmup, working, drop. Neu: top (Top-Satz), backoff (Back-off-Satz).
-- Bestehende Zeilen bleiben gültig (die neue Liste ist eine Obermenge).
alter table public.workout_sets drop constraint if exists workout_sets_set_type_check;
alter table public.workout_sets
  add constraint workout_sets_set_type_check check (set_type in ('warmup', 'working', 'drop', 'top', 'backoff'));

-- ───────────── Gewichtsabstufung je Übung ─────────────
-- Kleinster Gewichtsschritt, den der Nutzer an seinem Gerät tatsächlich hat (z. B. 1,25 kg Scheiben,
-- 5 kg Steckgewicht). null = Standard der Übung.
alter table public.exercise_preferences
  add column increment_kg numeric(4,2) check (increment_kg > 0 and increment_kg <= 50);
comment on column public.exercise_preferences.increment_kg is 'Eigene kleinste Gewichtsstufe in kg für Progressionsempfehlungen (null = Standard der Übung).';

-- ───────────── Langfristige Ziele ─────────────
create table public.training_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('exercise_weight', 'exercise_reps', 'weekly_sessions', 'muscle_frequency', 'maintain_strength')),
  exercise_id text references public.exercises(id) on delete cascade,
  muscle_id text,
  target_value numeric(7,2) check (target_value > 0 and target_value <= 2000),
  -- Ausgangswert beim Anlegen (für Fortschritt in Prozent), vom Server ermittelt.
  baseline_value numeric(7,2),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  achieved_at timestamptz,
  archived_at timestamptz,
  check (
    (kind in ('exercise_weight', 'exercise_reps', 'maintain_strength') and exercise_id is not null)
    or (kind = 'weekly_sessions' and target_value is not null)
    or (kind = 'muscle_frequency' and muscle_id is not null and target_value is not null)
  )
);
create index training_goals_user on public.training_goals(user_id) where archived_at is null;
alter table public.training_goals enable row level security;
create policy "own rows" on public.training_goals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────── Beta-Feedback ─────────────
create table public.beta_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null check (category in ('bug', 'annoying', 'missing_exercise', 'slow', 'unclear', 'idea')),
  message text not null check (char_length(message) between 3 and 2000),
  page text check (char_length(page) <= 200),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now()
);
create index beta_feedback_user on public.beta_feedback(user_id, created_at desc);
alter table public.beta_feedback enable row level security;
create policy "insert own" on public.beta_feedback for insert to authenticated with check (user_id = (select auth.uid()));
create policy "read own" on public.beta_feedback for select to authenticated using (user_id = (select auth.uid()));
create policy "delete own" on public.beta_feedback for delete to authenticated using (user_id = (select auth.uid()));
