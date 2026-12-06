-- ════════════════════════════════════════════════════════════════════════
-- Spotter – Initiales Schema
-- Prinzipien:
--   * Jede nutzerbezogene Tabelle hat user_id + Row Level Security.
--   * Historische Trainingsdaten sind von Plänen entkoppelt (versionierte Pläne).
--   * Nährwerte in Logs werden als Snapshot gespeichert (spätere Änderungen an
--     Lebensmitteln verändern die Historie nicht).
--   * Client-generierte UUIDs für Offline-Sync (idempotente Upserts).
--   * Abo-, Promo- und Nutzungszähler werden nur serverseitig geschrieben.
-- ════════════════════════════════════════════════════════════════════════

create extension if not exists pg_trgm with schema extensions;

-- ───────────── Hilfsfunktionen ─────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ───────────── Referenzdaten ─────────────
create table public.muscle_groups (
  id text primary key,
  name_de text not null,
  size text not null check (size in ('large','medium','small'))
);

create table public.data_sources (
  id text primary key,
  name text not null,
  -- Darf die Quelle (nach Einwilligung) an externe KI-Modelle übermittelt werden?
  ai_sharing_allowed boolean not null default false,
  notes text
);

-- ───────────── Nutzer ─────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  birth_year int check (birth_year between 1900 and 2100),
  sex text check (sex in ('male','female')),
  height_cm numeric(5,1) check (height_cm between 100 and 250),
  body_fat_pct numeric(4,1) check (body_fat_pct between 3 and 60),
  activity_level text check (activity_level in ('sedentary','light','moderate','active','very_active')),
  avg_daily_steps int check (avg_daily_steps between 0 and 100000),
  timezone text not null default 'Europe/Berlin',
  locale text not null default 'de-DE',
  theme text not null default 'system' check (theme in ('system','dark','light')),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

create table public.user_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  primary_goal text not null check (primary_goal in ('muscle_gain','fat_loss','strength','recomposition','maintenance','general_fitness','performance')),
  secondary_goal text check (secondary_goal in ('muscle_gain','fat_loss','strength','recomposition','maintenance','general_fitness','performance')),
  rate_preference text not null default 'moderate' check (rate_preference in ('slow','moderate','fast')),
  target_weight_kg numeric(5,1),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index user_goals_one_active on public.user_goals(user_id) where is_active;

create table public.training_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  experience text not null check (experience in ('beginner','intermediate','advanced')),
  days_per_week int not null check (days_per_week between 1 and 6),
  session_minutes int not null check (session_minutes between 20 and 150),
  preferred_weekdays int[] not null default '{}',
  location text not null default 'gym' check (location in ('gym','home')),
  equipment text[] not null default '{}',
  preferred_exercise_ids text[] not null default '{}',
  excluded_exercise_ids text[] not null default '{}',
  limitations text[] not null default '{}',
  priorities text[] not null default '{}' check (cardinality(priorities) <= 3),
  updated_at timestamptz not null default now()
);
create trigger training_preferences_updated before update on public.training_preferences for each row execute function public.set_updated_at();

create table public.nutrition_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  diet_type text not null default 'omnivore' check (diet_type in ('omnivore','vegetarian','vegan','pescetarian')),
  intolerances text[] not null default '{}',
  allergies text[] not null default '{}',
  preferred_foods text[] not null default '{}',
  meals_per_day int check (meals_per_day between 1 and 8),
  prep_time text check (prep_time in ('minimal','moderate','flexible')),
  budget text check (budget in ('low','medium','high')),
  updated_at timestamptz not null default now()
);
create trigger nutrition_preferences_updated before update on public.nutrition_preferences for each row execute function public.set_updated_at();

-- Einwilligungen (versioniert, widerrufbar)
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in (
    'terms','privacy_policy','health_data_processing','ai_coach','ai_health_data_sharing','product_analytics','reminders'
  )),
  version text not null,
  granted boolean not null,
  created_at timestamptz not null default now()
);
create index consents_user_type on public.consents(user_id, consent_type, created_at desc);

-- ───────────── Übungen ─────────────
create table public.exercises (
  id text primary key,
  owner_id uuid references auth.users(id) on delete cascade, -- null = globaler Katalog
  name_de text not null,
  name_en text not null,
  synonyms text[] not null default '{}',
  equipment text[] not null default '{}',
  pattern text not null,
  mechanics text not null check (mechanics in ('compound','isolation')),
  category text not null check (category in ('strength','cardio','mobility')),
  difficulty int not null default 1 check (difficulty between 1 and 3),
  instructions_de text,
  common_mistakes_de text[] not null default '{}',
  alternatives text[] not null default '{}',
  joint_stress text[] not null default '{}',
  load_increment_kg numeric(4,2) not null default 2.5,
  media_url text,
  media_license text,
  created_at timestamptz not null default now(),
  check (owner_id is not null or id !~ '^custom_')
);
create index exercises_owner on public.exercises(owner_id);
create index exercises_name_trgm on public.exercises using gin (name_de extensions.gin_trgm_ops);

create table public.exercise_muscles (
  exercise_id text not null references public.exercises(id) on delete cascade,
  muscle_id text not null references public.muscle_groups(id),
  role text not null check (role in ('primary','secondary')),
  primary key (exercise_id, muscle_id)
);

-- ───────────── Trainingspläne (versioniert) ─────────────
create table public.training_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  source text not null check (source in ('generated','manual','imported','coach','shared')),
  is_active boolean not null default false,
  archived_at timestamptz,
  current_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index training_plans_one_active on public.training_plans(user_id) where is_active;
create trigger training_plans_updated before update on public.training_plans for each row execute function public.set_updated_at();

create table public.training_plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.training_plans(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  version int not null,
  split text not null,
  style text not null,
  engine_version text,
  generator_input jsonb,
  rationale jsonb not null default '[]',
  volume jsonb,
  issues jsonb not null default '[]',
  change_note text,
  created_by text not null default 'user' check (created_by in ('user','engine','coach')),
  created_at timestamptz not null default now(),
  unique (plan_id, version)
);

create table public.training_days (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.training_plan_versions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position int not null,
  name text not null,
  kind text not null,
  weekday int check (weekday between 0 and 6),
  notes text,
  unique (plan_version_id, position)
);

create table public.planned_exercises (
  id uuid primary key default gen_random_uuid(),
  training_day_id uuid not null references public.training_days(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position int not null,
  exercise_id text not null references public.exercises(id),
  target_muscle text references public.muscle_groups(id),
  is_priority boolean not null default false,
  sets int not null check (sets between 1 and 10),
  rep_min int not null check (rep_min between 1 and 100),
  rep_max int not null check (rep_max >= rep_min and rep_max <= 100),
  target_rir numeric(3,1) check (target_rir between 0 and 5),
  rest_seconds int not null default 120 check (rest_seconds between 0 and 900),
  warmup_sets int not null default 0 check (warmup_sets between 0 and 6),
  superset_group text,
  set_style text not null default 'straight' check (set_style in ('straight','dropset')),
  start_weight_kg numeric(6,2),
  notes text,
  unique (training_day_id, position)
);

-- ───────────── Workouts (unabhängig von Planänderungen) ─────────────
create table public.workout_sessions (
  id uuid primary key, -- clientseitig erzeugt (Offline, Idempotenz)
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_version_id uuid references public.training_plan_versions(id) on delete set null,
  training_day_id uuid references public.training_days(id) on delete set null,
  name text not null,
  is_spontaneous boolean not null default false,
  status text not null default 'planned' check (status in ('planned','in_progress','partial','completed','skipped','aborted')),
  scheduled_date date,
  started_at timestamptz,
  finished_at timestamptz,
  aborted_by_user boolean not null default false,
  completion_ratio numeric(4,3),
  notes text,
  device_id text,
  client_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (finished_at is null or started_at is null or finished_at >= started_at)
);
create index workout_sessions_user_started on public.workout_sessions(user_id, started_at desc);
create index workout_sessions_user_scheduled on public.workout_sessions(user_id, scheduled_date);
create trigger workout_sessions_updated before update on public.workout_sessions for each row execute function public.set_updated_at();

create table public.workout_exercises (
  id uuid primary key,
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position int not null,
  exercise_id text not null references public.exercises(id),
  planned_exercise_id uuid references public.planned_exercises(id) on delete set null,
  skipped boolean not null default false,
  superset_group text,
  notes text,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_exercises_session on public.workout_exercises(session_id);
create index workout_exercises_user_exercise on public.workout_exercises(user_id, exercise_id);

create table public.workout_sets (
  id uuid primary key,
  workout_exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position int not null,
  set_type text not null default 'working' check (set_type in ('warmup','working','drop')),
  weight_kg numeric(6,2) check (weight_kg between 0 and 1000),
  reps int check (reps between 0 and 200),
  rir numeric(3,1) check (rir between 0 and 10),
  rpe numeric(3,1) check (rpe between 1 and 10),
  completed_at timestamptz,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_sets_exercise on public.workout_sets(workout_exercise_id);

create table public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null references public.exercises(id),
  record_type text not null check (record_type in ('weight','e1rm','reps_at_weight')),
  value numeric(8,2) not null,
  weight_kg numeric(6,2),
  reps int,
  workout_set_id uuid references public.workout_sets(id) on delete set null,
  achieved_at timestamptz not null
);
create index personal_records_user_ex on public.personal_records(user_id, exercise_id, record_type, achieved_at desc);

create table public.progression_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null references public.exercises(id),
  planned_exercise_id uuid references public.planned_exercises(id) on delete set null,
  kind text not null,
  targets jsonb not null,
  reason text not null,
  confidence text not null,
  flags text[] not null default '{}',
  engine_version text not null,
  status text not null default 'open' check (status in ('open','accepted','overridden','dismissed')),
  override jsonb,
  created_at timestamptz not null default now()
);

-- ───────────── Ernährung ─────────────
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade, -- null = geteilte Datenbank
  source text not null check (source in ('open_food_facts','user','spotter_curated')),
  source_ref text,
  barcode text,
  name text not null,
  brand text,
  basis text not null default '100g' check (basis in ('100g','100ml')),
  kcal numeric(7,1),
  protein_g numeric(6,2),
  carbs_g numeric(6,2),
  fat_g numeric(6,2),
  fiber_g numeric(6,2),
  sugar_g numeric(6,2),
  saturated_fat_g numeric(6,2),
  salt_g numeric(6,3),
  data_quality text not null default 'unverified' check (data_quality in ('verified','unverified','incomplete','user')),
  license text,
  fetched_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index foods_barcode_shared on public.foods(barcode) where owner_id is null and barcode is not null;
create index foods_owner on public.foods(owner_id);
create index foods_name_trgm on public.foods using gin ((coalesce(brand,'') || ' ' || name) extensions.gin_trgm_ops);

create table public.food_nutrients (
  food_id uuid not null references public.foods(id) on delete cascade,
  nutrient text not null,
  amount numeric(10,4),
  unit text not null,
  primary key (food_id, nutrient)
);

create table public.food_portions (
  id uuid primary key default gen_random_uuid(),
  food_id uuid not null references public.foods(id) on delete cascade,
  label text not null,
  unit text not null,
  grams numeric(7,2) not null check (grams > 0),
  is_estimate boolean not null default false
);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  servings numeric(5,2) not null default 1 check (servings > 0),
  instructions text,
  created_at timestamptz not null default now()
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id),
  amount_g numeric(7,1) not null check (amount_g > 0)
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.meals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id),
  amount_g numeric(7,1) not null check (amount_g > 0)
);

create table public.food_logs (
  id uuid primary key, -- clientseitig erzeugt
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null,
  meal_slot text not null check (meal_slot in ('breakfast','lunch','dinner','snack','custom')),
  meal_label text,
  food_id uuid references public.foods(id) on delete set null,
  recipe_id uuid references public.recipes(id) on delete set null,
  name_snapshot text not null,
  amount_g numeric(7,1),
  quantity numeric(7,2),
  portion_label text,
  kcal numeric(7,1),
  protein_g numeric(6,2),
  carbs_g numeric(6,2),
  fat_g numeric(6,2),
  fiber_g numeric(6,2),
  created_at timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index food_logs_user_date on public.food_logs(user_id, logged_date);

create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null,
  amount_ml int not null check (amount_ml between 1 and 5000),
  created_at timestamptz not null default now()
);
create index water_logs_user_date on public.water_logs(user_id, logged_date);

create table public.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  effective_from date not null,
  kcal int not null check (kcal between 800 and 8000),
  protein_g int not null,
  carbs_g int not null,
  fat_g int not null,
  fiber_g int,
  water_ml int,
  method text not null check (method in ('formula','adaptive','manual','coach')),
  engine_version text,
  explanation jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index nutrition_targets_user on public.nutrition_targets(user_id, effective_from desc, created_at desc);

-- ───────────── Körper ─────────────
create table public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5,2) not null check (weight_kg between 20 and 400),
  source text not null default 'manual' references public.data_sources(id),
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, measured_on, source)
);

create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_on date not null,
  kind text not null check (kind in ('waist','hip','chest','arm','thigh','calf','neck','body_fat','custom')),
  label text,
  value numeric(6,2) not null,
  unit text not null check (unit in ('cm','pct')),
  created_at timestamptz not null default now()
);

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  taken_on date not null,
  storage_path text not null,
  pose text,
  created_at timestamptz not null default now()
);

-- ───────────── Gesundheitsintegrationen ─────────────
create table public.health_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null references public.data_sources(id),
  status text not null check (status in ('connected','expired','error','disconnected')),
  scopes text[] not null default '{}',
  last_sync_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- Tokens: nur serverseitig (service_role) zugreifbar, verschlüsselt auf Anwendungsebene.
create table public.health_connection_secrets (
  connection_id uuid primary key references public.health_connections(id) on delete cascade,
  encrypted_tokens text not null,
  key_version int not null default 1,
  updated_at timestamptz not null default now()
);

create table public.health_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid references public.health_connections(id) on delete cascade,
  source text not null references public.data_sources(id),
  record_type text not null,
  start_at timestamptz not null,
  end_at timestamptz,
  value numeric(12,3),
  unit text,
  external_id text not null,
  payload jsonb,
  imported_at timestamptz not null default now(),
  unique (user_id, source, record_type, external_id)
);
create index health_records_user_type on public.health_records(user_id, record_type, start_at desc);

-- ───────────── Coach ─────────────
create table public.coach_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  created_at timestamptz not null default now()
);

create table public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.coach_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  model text,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index coach_messages_conv on public.coach_messages(conversation_id, created_at);

create table public.coach_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  message text not null,
  evidence jsonb not null default '{}', -- auf welchen Daten basiert der Hinweis
  valid_until timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.pending_coach_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.coach_conversations(id) on delete set null,
  action_type text not null,
  payload jsonb not null,
  current_state jsonb,
  proposed_state jsonb,
  reason text not null,
  expected_benefit text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','expired','reverted','failed')),
  applied_at timestamptz,
  reverted_at timestamptz,
  revert_payload jsonb,
  created_at timestamptz not null default now()
);

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  timezone text not null,
  metrics jsonb not null,
  narrative jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);

-- ───────────── Monetarisierung & Limits (nur serverseitig beschreibbar) ─────────────
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('free','pro')),
  source text not null check (source in ('beta','promo','trial','payment','admin')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create index subscriptions_user on public.subscriptions(user_id, ends_at);

create table public.promo_codes (
  code text primary key check (code = upper(code)),
  grants_plan text not null default 'pro' check (grants_plan in ('pro')),
  duration_days int not null check (duration_days between 1 and 730),
  max_redemptions int,
  redeemed_count int not null default 0,
  valid_until timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.promo_redemptions (
  code text not null references public.promo_codes(code),
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (code, user_id)
);

create table public.usage_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  period_date date not null,
  count int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (user_id, feature, period_date)
);

-- Datenschutzfreundliche Produktmetriken: keine Gesundheitswerte, nur Ereignisnamen.
create table public.product_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  event text not null check (event ~ '^[a-z_]{3,48}$'),
  created_at timestamptz not null default now()
);
create index product_events_event on public.product_events(event, created_at);

-- ════════════════════════════ Row Level Security ════════════════════════════
alter table public.muscle_groups enable row level security;
alter table public.data_sources enable row level security;
create policy "read muscle groups" on public.muscle_groups for select to anon, authenticated using (true);
create policy "read data sources" on public.data_sources for select to authenticated using (true);

alter table public.profiles enable row level security;
create policy "own profile select" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Generische "eigene Zeilen"-Policies
do $$
declare t text;
begin
  foreach t in array array[
    'user_goals','training_preferences','nutrition_preferences','training_plans','training_days','planned_exercises',
    'workout_sessions','workout_exercises','workout_sets','personal_records','progression_recommendations',
    'recipes','recipe_ingredients','meals','meal_items','food_logs','water_logs','nutrition_targets',
    'weight_logs','body_measurements','progress_photos','health_records','coach_conversations',
    'coach_recommendations','weekly_reports'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Einwilligungen: lesen und neue Einträge anlegen (Widerruf = neuer Eintrag), keine Änderung der Historie.
alter table public.consents enable row level security;
create policy "own consents select" on public.consents for select to authenticated using (user_id = (select auth.uid()));
create policy "own consents insert" on public.consents for insert to authenticated with check (user_id = (select auth.uid()));

-- Planversionen sind unveränderlich.
alter table public.training_plan_versions enable row level security;
create policy "own versions select" on public.training_plan_versions for select to authenticated using (user_id = (select auth.uid()));
create policy "own versions insert" on public.training_plan_versions for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.training_plans p where p.id = plan_id and p.user_id = (select auth.uid()))
);
create policy "own versions delete" on public.training_plan_versions for delete to authenticated using (user_id = (select auth.uid()));

-- Coach-Nachrichten: nur lesen und eigene Nachrichten anlegen; Assistant-Antworten schreibt der Server.
alter table public.coach_messages enable row level security;
create policy "own messages select" on public.coach_messages for select to authenticated using (user_id = (select auth.uid()));
create policy "own messages delete" on public.coach_messages for delete to authenticated using (user_id = (select auth.uid()));

-- Coach-Aktionen: Nutzer liest und entscheidet (Status), Anlage nur serverseitig.
alter table public.pending_coach_actions enable row level security;
create policy "own actions select" on public.pending_coach_actions for select to authenticated using (user_id = (select auth.uid()));

-- Übungen: globaler Katalog lesbar, eigene Übungen voll verwaltbar.
alter table public.exercises enable row level security;
create policy "read catalog and own" on public.exercises for select to authenticated using (owner_id is null or owner_id = (select auth.uid()));
create policy "insert own" on public.exercises for insert to authenticated with check (owner_id = (select auth.uid()) and id ~ '^custom_');
create policy "update own" on public.exercises for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own" on public.exercises for delete to authenticated using (owner_id = (select auth.uid()));

alter table public.exercise_muscles enable row level security;
create policy "read mapping" on public.exercise_muscles for select to authenticated using (
  exists (select 1 from public.exercises e where e.id = exercise_id and (e.owner_id is null or e.owner_id = (select auth.uid())))
);
create policy "write own mapping" on public.exercise_muscles for all to authenticated using (
  exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = (select auth.uid()))
) with check (
  exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = (select auth.uid()))
);

-- Lebensmittel: geteilte Datenbank lesbar (Schreiben nur serverseitig), eigene Lebensmittel verwaltbar.
alter table public.foods enable row level security;
create policy "read shared and own" on public.foods for select to authenticated using (owner_id is null or owner_id = (select auth.uid()));
create policy "insert own" on public.foods for insert to authenticated with check (owner_id = (select auth.uid()) and source = 'user');
create policy "update own" on public.foods for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own" on public.foods for delete to authenticated using (owner_id = (select auth.uid()));

alter table public.food_nutrients enable row level security;
alter table public.food_portions enable row level security;
create policy "read" on public.food_nutrients for select to authenticated using (
  exists (select 1 from public.foods f where f.id = food_id and (f.owner_id is null or f.owner_id = (select auth.uid())))
);
create policy "write own" on public.food_nutrients for all to authenticated using (
  exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid()))
) with check (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())));
create policy "read" on public.food_portions for select to authenticated using (
  exists (select 1 from public.foods f where f.id = food_id and (f.owner_id is null or f.owner_id = (select auth.uid())))
);
create policy "write own" on public.food_portions for all to authenticated using (
  exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid()))
) with check (exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid())));

-- Gesundheitsverbindungen: Nutzer sieht Status und kann trennen; Anlage/Token nur serverseitig.
alter table public.health_connections enable row level security;
create policy "own select" on public.health_connections for select to authenticated using (user_id = (select auth.uid()));
create policy "own delete" on public.health_connections for delete to authenticated using (user_id = (select auth.uid()));
alter table public.health_connection_secrets enable row level security; -- keine Policies: nur service_role

-- Abos, Promo, Zähler: Nutzer liest eigene Daten, schreibt nie direkt.
alter table public.subscriptions enable row level security;
create policy "own select" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
alter table public.promo_codes enable row level security; -- keine Policies
alter table public.promo_redemptions enable row level security;
create policy "own select" on public.promo_redemptions for select to authenticated using (user_id = (select auth.uid()));
alter table public.usage_counters enable row level security;
create policy "own select" on public.usage_counters for select to authenticated using (user_id = (select auth.uid()));
alter table public.product_events enable row level security;
create policy "own insert" on public.product_events for insert to authenticated with check (user_id = (select auth.uid()));

-- ════════════════════════════ Funktionen ════════════════════════════

-- Profil bei Registrierung anlegen
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(coalesce(new.raw_user_meta_data->>'display_name', ''), 60), ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Gutschein einlösen (atomar, serverseitig geprüft)
create or replace function public.redeem_promo_code(p_code text)
returns table (plan text, ends_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_code public.promo_codes%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_code from public.promo_codes where code = upper(trim(p_code)) for update;
  if not found or not v_code.active or (v_code.valid_until is not null and v_code.valid_until < now()) then
    raise exception 'invalid_code';
  end if;
  if v_code.max_redemptions is not null and v_code.redeemed_count >= v_code.max_redemptions then
    raise exception 'code_exhausted';
  end if;
  if exists (select 1 from public.promo_redemptions r where r.code = v_code.code and r.user_id = v_uid) then
    raise exception 'already_redeemed';
  end if;
  -- Verlängert eine laufende Pro-Mitgliedschaft statt sie zu überschreiben.
  select greatest(now(), coalesce(max(s.ends_at), now())) into v_start
    from public.subscriptions s where s.user_id = v_uid and s.plan = 'pro' and (s.ends_at is null or s.ends_at > now());
  v_end := v_start + make_interval(days => v_code.duration_days);
  insert into public.promo_redemptions(code, user_id) values (v_code.code, v_uid);
  update public.promo_codes set redeemed_count = redeemed_count + 1 where code = v_code.code;
  insert into public.subscriptions(user_id, plan, source, starts_at, ends_at) values (v_uid, 'pro', 'promo', v_start, v_end);
  return query select 'pro'::text, v_end;
end $$;
revoke all on function public.redeem_promo_code(text) from public, anon;
grant execute on function public.redeem_promo_code(text) to authenticated;

-- Nutzungszähler atomar erhöhen und Limit prüfen (für KI-Anfragen, serverseitig aufgerufen)
create or replace function public.consume_usage(p_feature text, p_limit int, p_day date)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  insert into public.usage_counters(user_id, feature, period_date, count)
  values (v_uid, p_feature, p_day, 1)
  on conflict (user_id, feature, period_date) do update set count = public.usage_counters.count + 1
  where public.usage_counters.count < p_limit
  returning count into v_count;
  if v_count is null then raise exception 'limit_reached'; end if;
  return v_count;
end $$;
revoke all on function public.consume_usage(text, int, date) from public, anon;
-- Aufruf nur mit der Sitzung des Nutzers; erhöht ausschließlich den eigenen Zähler.
grant execute on function public.consume_usage(text, int, date) to authenticated;
