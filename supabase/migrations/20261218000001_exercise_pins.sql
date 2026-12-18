-- Fortschritt → Kraft: Lieblingsübungen anpinnen (geräteübergreifend). Nur additiv.
alter table public.exercise_preferences add column pinned_at timestamptz;
comment on column public.exercise_preferences.pinned_at is 'Zeitpunkt, zu dem der Nutzer die Übung in der Kraftanalyse angepinnt hat (null = nicht angepinnt).';
