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

-- ───────────── Studiogeräte (Ergänzung des Katalogs, src/lib/domain/exercises/catalog-gym.ts) ─────────────
-- Rein additiv; bestehende IDs bleiben unverändert.
insert into public.exercises (id, name_de, name_en, synonyms, equipment, pattern, mechanics, category, difficulty, instructions_de, common_mistakes_de, alternatives, joint_stress, load_increment_kg, source, source_ref, unilateral) values
  ('pendulum_squat', 'Pendel-Kniebeuge (Pendulum Squat)', 'Pendulum Squat', array['Pendulum Squat', 'Pendelkniebeuge', 'Pendulum']::text[], array['machine']::text[], 'squat', 'compound', 'strength', 1, 'Rücken und Schultern fest an die Polster, Füße mittig bis leicht vorn auf der Plattform. Kontrolliert tief absenken, ohne Pause unten wieder hochdrücken.', array['Fersen heben ab', 'Becken löst sich unten vom Polster', 'Zu wenig Bewegungsumfang']::text[], array['hack_squat', 'leg_press', 'smith_squat']::text[], array['knee']::text[], 5, 'spotter', null, false),
  ('belt_squat', 'Belt Squat (Hüftgurt-Kniebeuge)', 'Belt Squat', array['Beltsquat', 'Hüftgurt Kniebeuge', 'Belt Squat Maschine']::text[], array['machine']::text[], 'squat', 'compound', 'strength', 1, 'Gurt um die Hüfte, Hände an den Griffen zur Stabilisierung. Aufrecht tief beugen und über die ganze Fußsohle hochdrücken. Belastet die Beine, ohne die Wirbelsäule zu beladen.', array['Oberkörper kippt weit nach vorn', 'Knie fallen nach innen']::text[], array['hack_squat', 'leg_press', 'goblet_squat']::text[], array['knee']::text[], 5, 'spotter', null, false),
  ('v_squat', 'V-Squat-Maschine', 'V-Squat Machine', array['V Squat', 'Power Squat Maschine']::text[], array['machine']::text[], 'squat', 'compound', 'strength', 1, 'Schultern unter die Polster, Rücken gerade. Kontrolliert tief beugen und kraftvoll strecken, ohne die Knie oben ganz durchzudrücken.', array['Halbe Wiederholungen', 'Knie schnappen oben durch']::text[], array['hack_squat', 'pendulum_squat', 'leg_press']::text[], array['knee']::text[], 5, 'spotter', null, false),
  ('seated_leg_press', 'Beinpresse sitzend (horizontal)', 'Seated Leg Press', array['Horizontale Beinpresse', 'Sitzende Beinpresse', 'Seated Leg Press']::text[], array['machine']::text[], 'squat', 'compound', 'strength', 1, 'Rücken an die Lehne, Füße schulterbreit auf der Platte. Knie kontrolliert Richtung Brust beugen, Becken bleibt am Polster, dann wegdrücken.', array['Becken rollt unten ein', 'Knie oben durchgedrückt']::text[], array['leg_press', 'hack_squat']::text[], array['knee']::text[], 5, 'spotter', null, false),
  ('hip_thrust_machine', 'Hip-Thrust-Maschine', 'Hip Thrust Machine', array['Glute Drive', 'Hip Thrust Gerät', 'Gesäßmaschine Hip Thrust']::text[], array['machine']::text[], 'hip_extension', 'compound', 'strength', 1, 'Oberer Rücken am Polster, Gurt über der Hüfte. Hüfte strecken, bis Oberkörper und Oberschenkel eine Linie bilden, oben kurz das Gesäß anspannen.', array['Hohlkreuz statt Hüftstreckung', 'Füße zu weit vorn (Beinbeuger übernimmt)']::text[], array['hip_thrust', 'glute_bridge']::text[], '{}'::text[], 5, 'spotter', null, false),
  ('glute_kickback_machine', 'Glute-Kickback-Maschine', 'Glute Kickback Machine', array['Gesäßmaschine', 'Glute Machine', 'Kickback Maschine']::text[], array['machine']::text[], 'hip_extension', 'isolation', 'strength', 1, 'Oberkörper stabil auf dem Polster, ein Bein drückt die Platte nach hinten oben, bis die Hüfte gestreckt ist. Kontrolliert zurück, Seite wechseln.', array['Bewegung aus dem unteren Rücken', 'Schwung statt Kontrolle']::text[], array['hip_thrust', 'glute_bridge']::text[], '{}'::text[], 2.5, 'spotter', null, true),
  ('hip_abduction_machine', 'Abduktorenmaschine', 'Hip Abduction Machine', array['Abduktoren', 'Abduktion Maschine', 'Hip Abductor', 'Thigh Abductor']::text[], array['machine']::text[], 'hip_abduction', 'isolation', 'strength', 1, 'Aufrecht sitzen, Polster außen an den Knien. Beine kontrolliert auseinanderdrücken und langsam zurückführen. Trainiert vor allem den mittleren Gesäßmuskel.', array['Gewicht fallen lassen', 'Zu kleiner Bewegungsumfang']::text[], array['cable_hip_abduction']::text[], '{}'::text[], 5, 'spotter', null, false),
  ('iso_lateral_row', 'Rudermaschine plate-loaded (iso-lateral)', 'Iso-Lateral Row', array['Hammer Strength Rudern', 'Iso Lateral Row', 'Low Row Maschine', 'Rudern Hebelmaschine']::text[], array['machine']::text[], 'horizontal_pull', 'compound', 'strength', 1, 'Brust an das Polster, Griffe mit gestreckten Armen fassen. Ellenbogen nach hinten ziehen, Schulterblätter zusammenführen, kontrolliert zurück. Beide Seiten arbeiten unabhängig.', array['Brust löst sich vom Polster', 'Schultern ziehen zu den Ohren']::text[], array['machine_row', 'chest_supported_row', 'seated_cable_row']::text[], '{}'::text[], 2.5, 'spotter', null, false),
  ('iso_lateral_pulldown', 'Latzug plate-loaded (iso-lateral)', 'Iso-Lateral Front Lat Pulldown', array['Hammer Strength Latzug', 'Front Pulldown Maschine', 'Latzugmaschine Hebel']::text[], array['machine']::text[], 'vertical_pull', 'compound', 'strength', 1, 'Oberschenkel unter die Polster, Griffe oben fassen. Ellenbogen nach unten zur Hüfte ziehen, Brust bleibt aufrecht, kontrolliert nach oben strecken.', array['Zurücklehnen mit Schwung', 'Arme oben nicht strecken']::text[], array['lat_pulldown', 'assisted_pull_up', 'single_arm_cable_pulldown']::text[], '{}'::text[], 2.5, 'spotter', null, false),
  ('neutral_grip_lat_pulldown', 'Latzug mit Neutralgriff (V-Griff)', 'Neutral-Grip Lat Pulldown', array['Latzug eng', 'V-Griff Latzug', 'Latzug parallel']::text[], array['cable']::text[], 'vertical_pull', 'compound', 'strength', 1, 'V-Griff oder parallele Griffe fassen, leicht zurückgelehnt. Griff zur oberen Brust ziehen, Ellenbogen eng am Körper, kontrolliert zurück.', array['Zu weites Zurücklehnen', 'Zug nur aus den Armen']::text[], array['lat_pulldown', 'close_grip_front_lat_pulldown', 'iso_lateral_pulldown']::text[], '{}'::text[], 2.5, 'spotter', null, false),
  ('iso_lateral_shoulder_press', 'Schulterpresse plate-loaded (iso-lateral)', 'Iso-Lateral Shoulder Press', array['Hammer Strength Schulterpresse', 'Schulterdrücken Hebelmaschine']::text[], array['machine']::text[], 'vertical_push', 'compound', 'strength', 1, 'Rücken an die Lehne, Griffe auf Schulterhöhe. Nach oben drücken, ohne die Ellenbogen ganz durchzustrecken, kontrolliert zurück bis etwa Kinnhöhe.', array['Hohlkreuz', 'Zu kurzer Bewegungsweg']::text[], array['machine_shoulder_press', 'seated_dumbbell_press', 'overhead_press']::text[], array['shoulder']::text[], 2.5, 'spotter', null, false),
  ('machine_incline_chest_press', 'Schrägbank-Brustpresse (Maschine)', 'Machine Incline Chest Press', array['Schräge Brustpresse', 'Incline Chest Press', 'Brustpresse schräg']::text[], array['machine']::text[], 'horizontal_push', 'compound', 'strength', 1, 'Sitz so einstellen, dass die Griffe auf Höhe der oberen Brust sind. Schulterblätter zurück, nach vorn oben drücken und kontrolliert zurückführen.', array['Schultern rollen nach vorn', 'Ellenbogen weit über Schulterhöhe']::text[], array['leverage_incline_chest_press', 'incline_dumbbell_press', 'smith_incline_press']::text[], array['shoulder']::text[], 5, 'spotter', null, false),
  ('bayesian_cable_curl', 'Bayesian Curl (Kabel hinter dem Körper)', 'Bayesian Cable Curl', array['Bayesian Curl', 'Kabelcurl hinter dem Körper', 'Einarmiger Kabelcurl rückwärts']::text[], array['cable']::text[], 'elbow_flexion', 'isolation', 'strength', 1, 'Mit dem Rücken zum tiefen Kabelzug stehen, Arm hinter dem Körper gestreckt. Unterarm nach vorn oben beugen, Ellenbogen bleibt hinter der Körperlinie, langsam zurück.', array['Ellenbogen wandert nach vorn', 'Oberkörper schwingt mit']::text[], array['cable_curl', 'incline_dumbbell_curl']::text[], '{}'::text[], 2.5, 'spotter', null, true),
  ('cable_y_raise', 'Y-Raise am Kabel', 'Cable Y-Raise', array['Y Raise', 'Kabel Y Heben']::text[], array['cable']::text[], 'shoulder_abduction', 'isolation', 'strength', 1, 'Zwei tiefe Kabelzüge über Kreuz greifen, leicht vorgebeugt. Arme in einem Y nach außen oben führen bis etwa Kopfhöhe, kontrolliert absenken.', array['Schwung aus dem Oberkörper', 'Schultern ziehen hoch']::text[], array['cable_lateral_raise', 'dumbbell_lateral_raise']::text[], array['shoulder']::text[], 1.25, 'spotter', null, false),
  ('seated_dumbbell_lateral_raise', 'Seitheben sitzend (Kurzhantel)', 'Seated Dumbbell Lateral Raise', array['Seitheben sitzend', 'Seated Lateral Raise']::text[], array['dumbbell', 'bench']::text[], 'shoulder_abduction', 'isolation', 'strength', 1, 'Aufrecht auf der Bank sitzen, Hanteln neben dem Körper. Arme leicht gebeugt seitlich bis Schulterhöhe heben, langsam absenken. Sitzen verhindert Schwung.', array['Hanteln über Schulterhöhe reißen', 'Handgelenke höher als Ellenbogen']::text[], array['dumbbell_lateral_raise', 'machine_lateral_raise', 'cable_lateral_raise']::text[], array['shoulder']::text[], 1, 'spotter', null, false),
  ('machine_rear_delt_row', 'Rudern breit für hintere Schulter (Maschine)', 'Machine Wide Row (Rear Delt)', array['Rear Delt Row', 'Rudern breit Maschine', 'Ellenbogen außen Rudern']::text[], array['machine']::text[], 'horizontal_pull', 'compound', 'strength', 1, 'Brust an das Polster, Griffe weit im Obergriff. Ellenbogen auf Schulterhöhe nach außen hinten ziehen, kurz halten, kontrolliert zurück.', array['Ellenbogen fallen nach unten', 'Zug mit Schwung']::text[], array['reverse_pec_deck', 'face_pull', 'dumbbell_reverse_fly']::text[], '{}'::text[], 2.5, 'spotter', null, false)
on conflict (id) do nothing;

insert into public.exercise_muscles (exercise_id, muscle_id, role) values
  ('pendulum_squat', 'quads', 'primary'),
  ('pendulum_squat', 'glutes', 'secondary'),
  ('pendulum_squat', 'adductors', 'secondary'),
  ('belt_squat', 'quads', 'primary'),
  ('belt_squat', 'glutes', 'primary'),
  ('belt_squat', 'adductors', 'secondary'),
  ('belt_squat', 'hamstrings', 'secondary'),
  ('v_squat', 'quads', 'primary'),
  ('v_squat', 'glutes', 'secondary'),
  ('v_squat', 'adductors', 'secondary'),
  ('seated_leg_press', 'quads', 'primary'),
  ('seated_leg_press', 'glutes', 'primary'),
  ('seated_leg_press', 'adductors', 'secondary'),
  ('hip_thrust_machine', 'glutes', 'primary'),
  ('hip_thrust_machine', 'hamstrings', 'secondary'),
  ('glute_kickback_machine', 'glutes', 'primary'),
  ('glute_kickback_machine', 'hamstrings', 'secondary'),
  ('hip_abduction_machine', 'glutes', 'primary'),
  ('iso_lateral_row', 'upper_back', 'primary'),
  ('iso_lateral_row', 'lats', 'primary'),
  ('iso_lateral_row', 'biceps', 'secondary'),
  ('iso_lateral_row', 'rear_delts', 'secondary'),
  ('iso_lateral_pulldown', 'lats', 'primary'),
  ('iso_lateral_pulldown', 'biceps', 'secondary'),
  ('iso_lateral_pulldown', 'upper_back', 'secondary'),
  ('neutral_grip_lat_pulldown', 'lats', 'primary'),
  ('neutral_grip_lat_pulldown', 'biceps', 'secondary'),
  ('neutral_grip_lat_pulldown', 'upper_back', 'secondary'),
  ('iso_lateral_shoulder_press', 'front_delts', 'primary'),
  ('iso_lateral_shoulder_press', 'side_delts', 'secondary'),
  ('iso_lateral_shoulder_press', 'triceps', 'secondary'),
  ('machine_incline_chest_press', 'chest', 'primary'),
  ('machine_incline_chest_press', 'front_delts', 'secondary'),
  ('machine_incline_chest_press', 'triceps', 'secondary'),
  ('bayesian_cable_curl', 'biceps', 'primary'),
  ('cable_y_raise', 'side_delts', 'primary'),
  ('cable_y_raise', 'rear_delts', 'secondary'),
  ('cable_y_raise', 'upper_back', 'secondary'),
  ('seated_dumbbell_lateral_raise', 'side_delts', 'primary'),
  ('machine_rear_delt_row', 'rear_delts', 'primary'),
  ('machine_rear_delt_row', 'upper_back', 'primary'),
  ('machine_rear_delt_row', 'biceps', 'secondary')
on conflict do nothing;
