-- Plan-Import: zwei verbreitete Übungen, die in Alpha-Progression-Plänen vorkommen und fehlten
-- (src/lib/domain/exercises/catalog-gym.ts). Rein additiv; bestehende IDs bleiben unverändert.
insert into public.exercises (id, name_de, name_en, synonyms, equipment, pattern, mechanics, category, difficulty, instructions_de, common_mistakes_de, alternatives, joint_stress, load_increment_kg, source, source_ref, unilateral) values
  ('cable_triceps_kickback', 'Trizeps-Kickback am Kabel', 'Cable Triceps Kickback', array['Trizeps Kickbacks Kabelzug', 'Kabel Kickback Trizeps', 'Cable Kickback Triceps']::text[], array['cable']::text[], 'elbow_extension', 'isolation', 'strength', 1, 'Am tiefen Kabelzug leicht vorgebeugt stehen, Oberarm eng am Körper und parallel zum Boden. Unterarm nach hinten strecken, kurz halten, kontrolliert zurück. Seite wechseln.', array['Oberarm schwingt mit', 'Schwung aus dem Oberkörper']::text[], array['tricep_dumbbell_kickback', 'cable_triceps_pushdown', 'overhead_cable_triceps_extension']::text[], '{}'::text[], 1.25, 'spotter', null, true),
  ('dumbbell_spider_curl', 'Spider Curl (Kurzhantel)', 'Dumbbell Spider Curl', array['Spider Curls Kurzhanteln', 'Spidercurl Kurzhantel', 'Spider Curl Dumbbell']::text[], array['dumbbell', 'bench']::text[], 'elbow_flexion', 'isolation', 'strength', 1, 'Bauchlings auf der Schrägbank, Arme hängen senkrecht nach unten. Hanteln ohne Schwung zu den Schultern curlen, Oberarme bleiben senkrecht, langsam absenken.', array['Ellenbogen wandern nach vorn', 'Halbe Wiederholungen']::text[], array['spider_curl', 'two_arm_dumbbell_preacher_curl', 'dumbbell_curl']::text[], '{}'::text[], 1, 'spotter', null, false)
on conflict (id) do nothing;

insert into public.exercise_muscles (exercise_id, muscle_id, role) values
  ('cable_triceps_kickback', 'triceps', 'primary'),
  ('dumbbell_spider_curl', 'biceps', 'primary')
on conflict do nothing;
