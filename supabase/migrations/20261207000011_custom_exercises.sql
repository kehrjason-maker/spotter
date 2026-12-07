-- Eigene Übungen: Erfassungsart, Einseitigkeit und Archivierung.
-- Rein additiv; bestehende Zeilen behalten ihre Werte (Standard = normale Zusatzlast, beidseitig, aktiv).

alter table public.exercises add column if not exists load_mode text check (load_mode in ('assisted', 'time'));
alter table public.exercises add column if not exists unilateral boolean not null default false;
-- Eigene Übungen, die schon in Trainings vorkommen, werden archiviert statt gelöscht (Verlauf bleibt lesbar).
alter table public.exercises add column if not exists archived_at timestamptz;

-- Eigene Übungen brauchen einen Namen in vernünftiger Länge (gilt für neue und geänderte Zeilen; bestehende bleiben unberührt).
alter table public.exercises drop constraint if exists exercises_custom_name_length;
alter table public.exercises add constraint exercises_custom_name_length check (owner_id is null or char_length(name_de) between 2 and 60) not valid;
