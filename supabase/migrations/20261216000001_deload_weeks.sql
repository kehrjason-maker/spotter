-- Training 2.0 Phase 4: Entlastungswoche (Deload) als echter Zustand.
-- Eine Entlastungswoche gilt für Kalendertage (Zeitzone des Profils) von starts_on bis ends_on.
-- Trainings, die in dieser Zeit abgeschlossen werden, tragen is_deload = true: Sie zählen für Verlauf
-- und Rekorde, aber nicht für Progressionsempfehlungen und die Ermüdungsbewertung.

create table public.deload_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  constraint deload_weeks_range check (ends_on >= starts_on and ends_on - starts_on <= 13)
);
comment on table public.deload_weeks is 'Vom Nutzer gestartete Entlastungswochen (Sätze reduziert, mehr Reserve, Progression pausiert).';

create index deload_weeks_user_starts on public.deload_weeks (user_id, starts_on desc);

alter table public.deload_weeks enable row level security;
create policy "own rows" on public.deload_weeks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.workout_sessions add column is_deload boolean not null default false;
comment on column public.workout_sessions.is_deload is 'Beim Abschluss gesetzt, wenn das Training in einer Entlastungswoche lag.';
