-- UX-Audit 2 (2026-12-07): fünf verbreitete Ruder- und Drückvarianten, die im Katalog fehlten
-- (src/lib/domain/exercises/catalog-gym.ts). Rein additiv; bestehende IDs bleiben unverändert.
-- Doppelte Katalogeinträge werden ohne Datenänderung im Code zusammengeführt (src/lib/domain/exercises/duplicates.ts).
insert into public.exercises (id, name_de, name_en, synonyms, equipment, pattern, mechanics, category, difficulty, instructions_de, common_mistakes_de, alternatives, joint_stress, load_increment_kg, source, source_ref, unilateral) values
  ('seal_row', 'Seal Row (Langhantel, Bauchlage)', 'Seal Row', array['Sealrow', 'Seal Rudern', 'Rudern in Bauchlage Langhantel']::text[], array['barbell', 'bench']::text[], 'horizontal_pull', 'compound', 'strength', 2, 'Bauchlings auf einer hohen Flachbank, Brust am Polster, Arme hängen gestreckt. Stange zum unteren Brustbein ziehen, Schulterblätter zusammen, kontrolliert absenken. Der Oberkörper bleibt ruhig, der untere Rücken wird nicht belastet.', array['Brust hebt vom Polster ab', 'Schwung aus den Beinen', 'Zu kurzer Zug']::text[], array['chest_supported_row', 'barbell_row', 'machine_row']::text[], '{}'::text[], 2.5, 'spotter', null, false),
  ('pendlay_row', 'Pendlay Row (Langhantel)', 'Pendlay Row', array['Pendlay Rudern', 'Pendlay-Rudern']::text[], array['barbell']::text[], 'horizontal_pull', 'compound', 'strength', 3, 'Oberkörper etwa parallel zum Boden, Rücken neutral, Stange liegt auf dem Boden. Explosiv zum unteren Brustbein ziehen und jede Wiederholung wieder auf dem Boden ablegen. Die Hüfte bleibt während des Zugs auf gleicher Höhe.', array['Oberkörper richtet sich auf', 'Runder Rücken', 'Schwung aus der Hüfte']::text[], array['barbell_row', 'seal_row', 'chest_supported_row']::text[], array['lower_back']::text[], 2.5, 'spotter', null, false),
  ('meadows_row', 'Meadows Row (Landmine, einarmig)', 'Meadows Row', array['Meadows Rudern', 'Landmine Rudern einarmig quer']::text[], array['barbell']::text[], 'horizontal_pull', 'compound', 'strength', 2, 'Seitlich neben dem Stangenende der Landmine stehen, vordere Hand auf dem Knie abstützen. Das dicke Ende im Obergriff greifen und den Ellenbogen nach hinten oben ziehen, kontrolliert ablassen. Seite wechseln.', array['Oberkörper dreht auf', 'Zu schweres Gewicht mit verkürztem Zug']::text[], array['dumbbell_row', 'one_arm_long_bar_row', 'seated_one_arm_cable_pulley_rows']::text[], '{}'::text[], 2.5, 'spotter', null, true),
  ('landmine_press', 'Landmine Press (einarmig)', 'Landmine Press', array['Landmine Drücken', 'Landmine Schulterdrücken', 'Single-Arm Landmine Press']::text[], array['barbell']::text[], 'vertical_push', 'compound', 'strength', 2, 'Stangenende der Landmine auf Schulterhöhe vor dem Körper halten, Bauch und Gesäß fest. Stange schräg nach vorn oben drücken, bis der Arm gestreckt ist, kontrolliert zurück. Schont die Schulter mehr als Drücken über Kopf. Seite wechseln.', array['Hohlkreuz', 'Schulter zieht zum Ohr']::text[], array['seated_dumbbell_press', 'machine_shoulder_press', 'incline_dumbbell_press']::text[], '{}'::text[], 2.5, 'spotter', null, true),
  ('t_bar_row_machine', 'T-Bar-Rudern mit Brustauflage (Maschine)', 'Chest-Supported T-Bar Row Machine', array['T-Bar Rudern Maschine', 'T Bar Row Maschine', 'Brustgestütztes T-Bar-Rudern', 'Chest Supported T-Bar Row']::text[], array['machine']::text[], 'horizontal_pull', 'compound', 'strength', 1, 'Brust fest ans Polster, Füße auf die Trittfläche. Griffe zum Körper ziehen, Schulterblätter zusammenführen, kurz halten und langsam zurück in die Dehnung. Je breiter der Griff, desto mehr oberer Rücken.', array['Brust löst sich vom Polster', 'Schultern ziehen nach oben']::text[], array['machine_row', 'iso_lateral_row', 'chest_supported_row']::text[], '{}'::text[], 2.5, 'spotter', null, false)
on conflict (id) do nothing;

insert into public.exercise_muscles (exercise_id, muscle_id, role) values
  ('seal_row', 'upper_back', 'primary'),
  ('seal_row', 'lats', 'primary'),
  ('seal_row', 'rear_delts', 'secondary'),
  ('seal_row', 'biceps', 'secondary'),
  ('pendlay_row', 'upper_back', 'primary'),
  ('pendlay_row', 'lats', 'primary'),
  ('pendlay_row', 'rear_delts', 'secondary'),
  ('pendlay_row', 'biceps', 'secondary'),
  ('pendlay_row', 'lower_back', 'secondary'),
  ('meadows_row', 'lats', 'primary'),
  ('meadows_row', 'upper_back', 'primary'),
  ('meadows_row', 'rear_delts', 'secondary'),
  ('meadows_row', 'biceps', 'secondary'),
  ('meadows_row', 'forearms', 'secondary'),
  ('landmine_press', 'front_delts', 'primary'),
  ('landmine_press', 'chest', 'primary'),
  ('landmine_press', 'triceps', 'secondary'),
  ('landmine_press', 'side_delts', 'secondary'),
  ('t_bar_row_machine', 'upper_back', 'primary'),
  ('t_bar_row_machine', 'lats', 'primary'),
  ('t_bar_row_machine', 'rear_delts', 'secondary'),
  ('t_bar_row_machine', 'biceps', 'secondary')
on conflict do nothing;

-- Katalogpflege (nur Stammdaten des globalen Katalogs, keine Nutzerdaten; entspricht src/lib/domain/exercises/catalog-core.ts):
-- „Abduktion (Maschine)“ ist die kanonische „Abduktorenmaschine“ und wird als Abduktion statt Hüftstreckung geführt.
update public.exercises
set name_de = 'Abduktorenmaschine',
    name_en = 'Hip Abduction Machine',
    synonyms = array['Abduktion (Maschine)', 'Abduktoren', 'Abduktionsmaschine', 'Hip Abduction', 'Machine Hip Abduction']::text[],
    pattern = 'hip_abduction',
    instructions_de = 'Aufrecht sitzen, Polster außen an den Knien. Beine kontrolliert auseinanderdrücken und langsam zurückführen. Trainiert vor allem den mittleren Gesäßmuskel.',
    common_mistakes_de = array['Schwung', 'Gewicht fallen lassen', 'Zu kleiner Bewegungsumfang']::text[]
where id = 'cable_hip_abduction' and owner_id is null;
-- Falsche Synonyme: Chin-up und Sit-up sind eigene Übungen (chin_up, sit_up).
update public.exercises set synonyms = array_remove(synonyms, 'Chin-up') where id = 'pull_up' and owner_id is null;
update public.exercises set synonyms = array_remove(synonyms, 'Sit-up') where id = 'crunch' and owner_id is null;
