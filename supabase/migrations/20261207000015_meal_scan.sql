-- KI-Foto-Erfassung (Meal Scanner): Protokoll je Analyse und eigene Einwilligungen.
-- Nur additive Änderungen. Fotos werden NICHT gespeichert (weder Datenbank noch Storage).

-- ───────────── Einwilligungen: Foto-Analyse und Personalisierung ─────────────
alter table public.consents drop constraint if exists consents_consent_type_check;
alter table public.consents add constraint consents_consent_type_check check (consent_type in (
  'terms','privacy_policy','health_data_processing','ai_coach','ai_health_data_sharing','product_analytics','reminders',
  'ai_meal_scan','ai_meal_scan_personalization'
));

-- ───────────── Scan-Protokoll ─────────────
-- Enthält erkannte Lebensmittel und Mengen (für Verlauf, Lernhinweise, Kosten), kein Bild.
-- Schreiben nur serverseitig (service_role), Lesen und Löschen durch den Nutzer selbst.
create table public.meal_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Vom Client je Analyse erzeugt: Schutz vor doppelten Anfragen (z. B. Doppeltipp, Wiederholung).
  request_key uuid not null,
  kind text not null default 'photo' check (kind in ('photo','correction')),
  status text not null default 'pending' check (status in ('pending','analyzed','failed','cancelled','saved')),
  provider text not null check (char_length(provider) <= 40),
  model text check (char_length(model) <= 80),
  image_count smallint not null default 0 check (image_count between 0 and 2),
  image_bytes int check (image_bytes between 0 and 10000000),
  input_tokens int check (input_tokens >= 0),
  output_tokens int check (output_tokens >= 0),
  cache_read_tokens int check (cache_read_tokens >= 0),
  cache_write_tokens int check (cache_write_tokens >= 0),
  -- Geschätzte Kosten in Mikro-Dollar (Listenpreis × Token); null = Modellpreis unbekannt.
  cost_micro_usd bigint check (cost_micro_usd >= 0),
  duration_ms int check (duration_ms >= 0),
  error text check (char_length(error) <= 200),
  result jsonb,
  -- Was der Nutzer am Ende gespeichert hat (Mengen, Austausche) – Grundlage für Lernhinweise.
  final jsonb,
  created_at timestamptz not null default now(),
  saved_at timestamptz,
  unique (user_id, request_key)
);
create index meal_scans_user_created on public.meal_scans(user_id, created_at desc);
comment on table public.meal_scans is 'KI-Foto-Erfassung: ein Eintrag je Analyse. Keine Bilder. Schreiben nur serverseitig.';

alter table public.meal_scans enable row level security;
create policy "own select" on public.meal_scans for select to authenticated using (user_id = (select auth.uid()));
create policy "own delete" on public.meal_scans for delete to authenticated using (user_id = (select auth.uid()));
-- Kein insert/update für authenticated: Kosten und Status schreibt nur der Server.
revoke insert, update on public.meal_scans from anon, authenticated;
