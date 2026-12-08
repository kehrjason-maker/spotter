-- Newsletter-Einwilligung (Neuigkeiten, Angebote, Updates per E-Mail).
-- Nur additive Änderungen: neuer Einwilligungstyp, Registrierungs-Trigger übernimmt das Häkchen,
-- Auswertungsfunktion nur für das Dashboard (service_role / SQL-Editor), nicht für App-Nutzer.

-- ───────────── Einwilligungstyp ─────────────
alter table public.consents drop constraint if exists consents_consent_type_check;
alter table public.consents add constraint consents_consent_type_check check (consent_type in (
  'terms','privacy_policy','health_data_processing','ai_coach','ai_health_data_sharing','product_analytics','reminders',
  'ai_meal_scan','ai_meal_scan_personalization',
  'newsletter'
));

-- ───────────── Registrierung: Häkchen als Einwilligung speichern ─────────────
-- Bei der Registrierung gibt es noch keine Sitzung (E-Mail-Bestätigung), deshalb kommt die Wahl über
-- die Nutzer-Metadaten und wird hier mit Zeitpunkt und Textversion festgehalten. Ohne Häkchen: keine Zeile.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(coalesce(new.raw_user_meta_data->>'display_name', ''), 60), ''));
  if coalesce(new.raw_user_meta_data->>'newsletter_opt_in', '') = 'true' then
    insert into public.consents (user_id, consent_type, version, granted)
    values (
      new.id,
      'newsletter',
      left(coalesce(nullif(new.raw_user_meta_data->>'newsletter_consent_version', ''), 'unbekannt'), 60),
      true
    );
  end if;
  return new;
end $$;

-- ───────────── Auswertung: aktuell angemeldete Adressen ─────────────
-- Jüngste Newsletter-Zeile je Person muss eine Zustimmung sein, E-Mail-Adresse bestätigt.
-- Aufruf im Supabase SQL-Editor: select * from public.newsletter_subscribers();
create or replace function public.newsletter_subscribers()
returns table (email text, opted_in_at timestamptz, consent_version text, email_confirmed boolean)
language sql stable security definer set search_path = '' as $$
  select u.email::text, c.created_at, c.version, u.email_confirmed_at is not null
  from auth.users u
  join lateral (
    select x.granted, x.version, x.created_at
    from public.consents x
    where x.user_id = u.id and x.consent_type = 'newsletter'
    order by x.created_at desc
    limit 1
  ) c on true
  where c.granted
  order by c.created_at desc;
$$;
revoke execute on function public.newsletter_subscribers() from public, anon, authenticated;
