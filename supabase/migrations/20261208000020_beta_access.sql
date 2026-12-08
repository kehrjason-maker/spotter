-- Geschlossene Beta: Einladungscodes, Begrenzung der Testerzahl, Kennzeichnung von Beta-Konten,
-- Verwaltungsrolle für Jason. Dazu Sicherheits-Nachbesserungen aus dem Pre-Beta-Audit (Supabase Advisors).
-- Nur additive Änderungen; bestehende Konten bleiben nutzbar (werden als „existing“ übernommen).

-- ───────────── Einstellungen (genau eine Zeile) ─────────────
create table public.beta_settings (
  id boolean primary key default true check (id),
  -- Lokal/Tests offen; in Produktion beim Deploy gezielt auf true gesetzt (RELEASE_CHECKLIST.md).
  invite_required boolean not null default false,
  -- Höchstzahl aktiver Beta-Konten (ohne Admin-/Testkonten); null = unbegrenzt.
  max_members int check (max_members is null or max_members > 0) default 20,
  updated_at timestamptz not null default now()
);
insert into public.beta_settings (id) values (true) on conflict do nothing;
alter table public.beta_settings enable row level security; -- keine Policies: nur Server/Funktionen

-- ───────────── Einladungscodes ─────────────
create table public.beta_invites (
  code text primary key check (code = upper(code) and char_length(code) between 6 and 40),
  max_uses int not null default 1 check (max_uses > 0),
  used_count int not null default 0 check (used_count >= 0),
  valid_until timestamptz,
  active boolean not null default true,
  -- Freitext zur Zuordnung (z. B. „Gruppe Studio“), bitte ohne personenbezogene Daten.
  note text check (char_length(note) <= 120),
  created_at timestamptz not null default now()
);
alter table public.beta_invites enable row level security; -- keine Policies: nur Server/Funktionen

-- ───────────── Beta-Konten ─────────────
create table public.beta_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  invite_code text references public.beta_invites(code) on delete set null,
  -- invite: per Code registriert · open: Registrierung war offen · existing: Konto vor der Beta · admin: vom Server angelegt (Tests/Support)
  source text not null check (source in ('invite', 'open', 'existing', 'admin')),
  active boolean not null default true,
  joined_at timestamptz not null default now()
);
alter table public.beta_members enable row level security;
create policy "own select" on public.beta_members for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.beta_members from anon, authenticated;

insert into public.beta_members (user_id, source)
select u.id, 'existing' from auth.users u
on conflict (user_id) do nothing;

-- ───────────── Verwaltung ─────────────
create table public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
create policy "own select" on public.app_admins for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.app_admins from anon, authenticated;

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

-- ───────────── Prüfung eines Codes vor der Registrierung ─────────────
-- Liefert 'open' (kein Code nötig), 'ok', 'invalid' oder 'full'. Codes haben ≥ 48 Bit Zufall.
create or replace function public.beta_invite_status(p_code text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_settings public.beta_settings%rowtype;
  v_inv public.beta_invites%rowtype;
  v_count int;
begin
  select * into v_settings from public.beta_settings where id;
  if not coalesce(v_settings.invite_required, false) then return 'open'; end if;
  select * into v_inv from public.beta_invites i where i.code = upper(trim(coalesce(p_code, '')));
  if not found or not v_inv.active or (v_inv.valid_until is not null and v_inv.valid_until < now()) or v_inv.used_count >= v_inv.max_uses then
    return 'invalid';
  end if;
  select count(*) into v_count from public.beta_members m where m.active and m.source <> 'admin';
  if v_settings.max_members is not null and v_count >= v_settings.max_members then return 'full'; end if;
  return 'ok';
end $$;
revoke all on function public.beta_invite_status(text) from public;
grant execute on function public.beta_invite_status(text) to anon, authenticated;

-- ───────────── Registrierung: Profil, Newsletter, Beta-Zugang ─────────────
-- Die Prüfung liegt in der Datenbank, damit sie auch bei direkten Aufrufen der Auth-API gilt.
-- app_metadata kann nur der Server setzen (beta_bypass für Test- und Supportkonten).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.beta_settings%rowtype;
  v_code text := upper(trim(coalesce(new.raw_user_meta_data->>'beta_invite_code', '')));
  v_inv public.beta_invites%rowtype;
  v_count int;
  v_source text := 'open';
begin
  if coalesce(new.raw_app_meta_data->>'beta_bypass', '') = 'true' then
    v_source := 'admin';
  else
    -- Zeile sperren: gleichzeitige Registrierungen werden nacheinander gegen die Höchstzahl geprüft.
    select * into v_settings from public.beta_settings where id for update;
    if coalesce(v_settings.invite_required, false) then
      select * into v_inv from public.beta_invites i where i.code = v_code for update;
      if not found or not v_inv.active or (v_inv.valid_until is not null and v_inv.valid_until < now()) or v_inv.used_count >= v_inv.max_uses then
        raise exception 'beta_invite_invalid';
      end if;
      select count(*) into v_count from public.beta_members m where m.active and m.source <> 'admin';
      if v_settings.max_members is not null and v_count >= v_settings.max_members then
        raise exception 'beta_full';
      end if;
      update public.beta_invites i set used_count = i.used_count + 1 where i.code = v_code;
      v_source := 'invite';
    end if;
  end if;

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
  insert into public.beta_members (user_id, invite_code, source)
  values (new.id, case when v_source = 'invite' then v_code end, v_source)
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ───────────── Verwaltungsfunktionen (nur app_admins) ─────────────
create or replace function public.admin_create_beta_invites(p_count int, p_max_uses int default 1, p_valid_days int default 60, p_note text default null)
returns setof text language plpgsql security definer set search_path = '' as $$
declare
  i int;
  v_code text;
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  if p_count is null or p_count < 1 or p_count > 50 then raise exception 'invalid_count'; end if;
  if p_max_uses is null or p_max_uses < 1 or p_max_uses > 100 then raise exception 'invalid_max_uses'; end if;
  for i in 1..p_count loop
    -- 12 Hex-Zeichen aus gen_random_uuid (kryptografischer Zufall) = 48 Bit
    v_code := 'BETA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-'
      || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-'
      || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.beta_invites (code, max_uses, valid_until, note)
    values (v_code, p_max_uses, case when p_valid_days is null then null else now() + make_interval(days => p_valid_days) end, left(p_note, 120));
    return next v_code;
  end loop;
end $$;
revoke all on function public.admin_create_beta_invites(int, int, int, text) from public, anon;
grant execute on function public.admin_create_beta_invites(int, int, int, text) to authenticated;

create or replace function public.admin_set_beta_invite_active(p_code text, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  update public.beta_invites set active = p_active where code = upper(trim(p_code));
end $$;
revoke all on function public.admin_set_beta_invite_active(text, boolean) from public, anon;
grant execute on function public.admin_set_beta_invite_active(text, boolean) to authenticated;

create or replace function public.admin_update_beta_settings(p_invite_required boolean, p_max_members int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  if p_max_members is not null and (p_max_members < 1 or p_max_members > 10000) then raise exception 'invalid_max_members'; end if;
  update public.beta_settings set invite_required = p_invite_required, max_members = p_max_members, updated_at = now() where id;
end $$;
revoke all on function public.admin_update_beta_settings(boolean, int) from public, anon;
grant execute on function public.admin_update_beta_settings(boolean, int) to authenticated;

-- Übersicht für die Verwaltungsseite: Einstellungen, Zahl der Konten, Codes (ohne E-Mail-Adressen).
create or replace function public.admin_beta_access()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' from public.beta_settings s where s.id),
    'members', jsonb_build_object(
      'active', (select count(*) from public.beta_members m where m.active and m.source <> 'admin'),
      'by_source', (select coalesce(jsonb_object_agg(x.source, x.cnt), '{}'::jsonb) from (select m.source, count(*) cnt from public.beta_members m group by m.source) x)),
    'invites', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from public.beta_invites i), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_beta_access() from public, anon;
grant execute on function public.admin_beta_access() to authenticated;

-- ───────────── Sicherheits-Nachbesserungen (Supabase Advisors, 2026-12-08) ─────────────
alter function public.set_updated_at() set search_path = '';
do $$
begin
  -- Von Supabase („Auto-RLS“) angelegte Hilfsfunktion: nicht über die API aufrufbar machen.
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

-- ═════════════ Fehlerüberwachung (datenschutzfreundlich) ═════════════
-- Keine Nutzer-ID, keine Trainings-, Körper- oder Ernährungswerte. Geräte-ID ist eine zufällige Kennung je Installation.
-- Schreiben nur über den Server (/api/telemetry, reportServerError) mit Secret Key.
create table public.app_errors (
  id bigint generated always as identity primary key,
  source text not null check (source in ('client', 'server')),
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),
  area text check (char_length(area) <= 120),
  message text check (char_length(message) <= 300),
  digest text check (char_length(digest) <= 60),
  app_version text check (char_length(app_version) <= 40),
  device_id uuid,
  agent text check (char_length(agent) <= 40),
  created_at timestamptz not null default now()
);
create index app_errors_created on public.app_errors(created_at desc);
create index app_errors_device on public.app_errors(device_id, created_at desc);
alter table public.app_errors enable row level security; -- keine Policies: nur service_role

-- Aufbewahrung: Einträge älter als 90 Tage löschen (im SQL-Editor oder per Cron aufrufen).
create or replace function public.prune_app_errors()
returns int language sql security definer set search_path = '' as $$
  with d as (delete from public.app_errors where created_at < now() - interval '90 days' returning 1) select count(*)::int from d;
$$;
revoke all on function public.prune_app_errors() from public, anon, authenticated;

-- Produktereignisse: nur festgelegte Namen, höchstens ein „app_open“ je Tag und Konto.
alter table public.product_events drop constraint if exists product_events_event_check;
alter table public.product_events add constraint product_events_event_check
  check (event in ('onboarding_completed', 'first_plan_created', 'app_open', 'feedback_sent'));
create unique index if not exists product_events_app_open_daily on public.product_events (user_id, ((created_at at time zone 'UTC')::date)) where event = 'app_open';

-- ═════════════ Feedback 2.0 ═════════════
alter table public.beta_feedback drop constraint if exists beta_feedback_category_check;
alter table public.beta_feedback add constraint beta_feedback_category_check check (category in (
  -- aktuell in der App
  'bug', 'improvement', 'missing_exercise', 'missing_food', 'usability', 'performance', 'general',
  -- frühere Kategorien (bestehende Einträge bleiben gültig)
  'annoying', 'slow', 'unclear', 'idea'));
alter table public.beta_feedback
  add column details text check (char_length(details) <= 4000),
  add column area text check (char_length(area) <= 40),
  -- nur mit ausdrücklicher Zustimmung im Formular; enthält Gerät/Browser/Bildschirm, keine Inhalte
  add column tech_info jsonb check (tech_info is null or pg_column_size(tech_info) <= 2000),
  add column screenshot_path text check (char_length(screenshot_path) <= 200),
  add column status text not null default 'new' check (status in ('new', 'planned', 'done', 'wontfix'));

-- Missbrauchsschutz: höchstens 20 Rückmeldungen je Stunde und Konto.
create or replace function public.beta_feedback_rate_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.beta_feedback f where f.user_id = new.user_id and f.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'feedback_rate_limited';
  end if;
  return new;
end $$;
revoke all on function public.beta_feedback_rate_limit() from public, anon, authenticated;
create trigger beta_feedback_rate_limit before insert on public.beta_feedback for each row execute function public.beta_feedback_rate_limit();

-- Screenshots: privater Speicher, je Konto ein Ordner (<user_id>/<datei>), lesbar nur für die Person und Admins.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback', 'feedback', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
create policy "feedback upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'feedback' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "feedback read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'feedback' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_app_admin()));
create policy "feedback delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'feedback' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ═════════════ Verwaltung: Feedback, Fehler, Kennzahlen (nur app_admins, ohne E-Mail-Adressen) ═════════════
create or replace function public.admin_feedback(p_limit int default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'created_at', f.created_at, 'category', f.category, 'message', f.message, 'details', f.details,
      'area', f.area, 'page', f.page, 'app_version', f.app_version, 'tech_info', f.tech_info,
      'screenshot_path', f.screenshot_path, 'status', f.status,
      -- pseudonyme Kurzkennung, damit mehrere Meldungen derselben Person erkennbar sind
      'reporter', left(md5(f.user_id::text), 8)
    ) order by f.created_at desc)
    from (select * from public.beta_feedback order by created_at desc limit least(greatest(p_limit, 1), 1000)) f
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_feedback(int) from public, anon;
grant execute on function public.admin_feedback(int) to authenticated;

create or replace function public.admin_set_feedback_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  update public.beta_feedback set status = p_status where id = p_id;
end $$;
revoke all on function public.admin_set_feedback_status(uuid, text) from public, anon;
grant execute on function public.admin_set_feedback_status(uuid, text) to authenticated;

create or replace function public.admin_app_errors(p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 90));
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'by_kind', coalesce((select jsonb_agg(x order by x.count desc) from (
      select e.source, e.kind, count(*) as count, count(distinct e.device_id) as devices, max(e.created_at) as last_seen
      from public.app_errors e where e.created_at >= v_since group by e.source, e.kind) x), '[]'::jsonb),
    'latest', coalesce((select jsonb_agg(to_jsonb(y) - 'device_id' order by y.created_at desc) from (
      select * from public.app_errors e where e.created_at >= v_since order by e.created_at desc limit 50) y), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_app_errors(int) from public, anon;
grant execute on function public.admin_app_errors(int) to authenticated;

-- Beta-Kennzahlen: nur Summen über Beta-Konten (Admin-/Testkonten ausgenommen), keine Einzelpersonen.
create or replace function public.admin_beta_metrics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  if not public.is_app_admin() then raise exception 'forbidden'; end if;
  with m as (
    select bm.user_id, bm.joined_at, (bm.joined_at at time zone 'Europe/Berlin')::date as join_day
    from public.beta_members bm where bm.source <> 'admin'
  ),
  active_days as (
    select pe.user_id, (pe.created_at at time zone 'Europe/Berlin')::date as day from public.product_events pe where pe.event = 'app_open'
    union
    select s.user_id, (s.started_at at time zone 'Europe/Berlin')::date from public.workout_sessions s where s.started_at is not null
    union
    select f.user_id, f.logged_date from public.food_logs f
  ),
  ret as (
    select n, count(*) filter (where m.join_day + n <= (now() at time zone 'Europe/Berlin')::date) as eligible,
      count(*) filter (where m.join_day + n <= (now() at time zone 'Europe/Berlin')::date
        and exists (select 1 from active_days a where a.user_id = m.user_id and a.day = m.join_day + n)) as retained
    from m cross join (values (1), (7), (14)) as d(n) group by n
  )
  select jsonb_build_object(
    'funnel', jsonb_build_object(
      'registered', (select count(*) from m),
      'email_confirmed', (select count(*) from m join auth.users u on u.id = m.user_id where u.email_confirmed_at is not null),
      'onboarding_completed', (select count(*) from m join public.profiles p on p.id = m.user_id where p.onboarding_completed_at is not null),
      'has_plan', (select count(distinct tp.user_id) from public.training_plans tp join m on m.user_id = tp.user_id),
      'started_workout', (select count(distinct s.user_id) from public.workout_sessions s join m on m.user_id = s.user_id),
      'saved_workout', (select count(distinct s.user_id) from public.workout_sessions s join m on m.user_id = s.user_id where s.finalized_at is not null),
      'logged_food', (select count(distinct f.user_id) from public.food_logs f join m on m.user_id = f.user_id),
      'sent_feedback', (select count(distinct f.user_id) from public.beta_feedback f join m on m.user_id = f.user_id)
    ),
    'workouts', (select jsonb_build_object(
        'completed', count(*) filter (where s.status = 'completed'),
        'partial', count(*) filter (where s.status = 'partial'),
        'aborted', count(*) filter (where s.status = 'aborted'),
        'spontaneous', count(*) filter (where s.is_spontaneous and s.finalized_at is not null))
      from public.workout_sessions s join m on m.user_id = s.user_id),
    'retention', coalesce((select jsonb_object_agg('d' || n, jsonb_build_object('eligible', eligible, 'retained', retained)) from ret), '{}'::jsonb),
    'active_last_7_days', (select count(distinct a.user_id) from active_days a join m on m.user_id = a.user_id where a.day > (now() at time zone 'Europe/Berlin')::date - 7),
    'returning_users', (select count(*) from (select a.user_id from active_days a join m on m.user_id = a.user_id group by a.user_id having count(distinct a.day) >= 2) r),
    'feedback_by_category', coalesce((select jsonb_object_agg(x.category, x.c) from (select f.category, count(*) c from public.beta_feedback f group by f.category) x), '{}'::jsonb),
    'errors_7_days', (select count(*) from public.app_errors e where e.created_at > now() - interval '7 days')
  ) into v;
  return v;
end $$;
revoke all on function public.admin_beta_metrics() from public, anon;
grant execute on function public.admin_beta_metrics() to authenticated;

-- Aktiver Tag (für Wiederkehr-Kennzahlen): höchstens ein Eintrag je Tag, doppelte Aufrufe werden ignoriert.
create or replace function public.mark_app_open()
returns void language sql security invoker set search_path = '' as $$
  insert into public.product_events (user_id, event) values ((select auth.uid()), 'app_open') on conflict do nothing;
$$;
revoke all on function public.mark_app_open() from public, anon;
grant execute on function public.mark_app_open() to authenticated;
