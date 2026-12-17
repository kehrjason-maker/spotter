-- Ernährung 2.0 (nur additiv): Einstellungen, Suchverlauf, Favoriten, Aktivitäten, Tagesnotizen,
-- schnellere und fehlertolerantere Lebensmittelsuche mit Seiten (Pagination).

-- ───────────── Einstellungen je Person ─────────────
-- Keine festen Ziele: alle Werte sind optional (null = nicht festgelegt), außer der Glasgröße
-- (reine Bedienvorgabe für den Wasser-Knopf).
alter table public.nutrition_preferences
  add column if not exists add_burned_kcal boolean not null default false,
  add column if not exists water_goal_ml int check (water_goal_ml between 250 and 10000),
  add column if not exists glass_ml int not null default 250 check (glass_ml between 50 and 2000),
  add column if not exists step_goal int check (step_goal between 500 and 100000),
  add column if not exists meal_kcal_targets jsonb check (meal_kcal_targets is null or (jsonb_typeof(meal_kcal_targets) = 'object' and pg_column_size(meal_kcal_targets) < 2000));

-- ───────────── Suchverlauf (je Person, ohne Duplikate) ─────────────
create table public.food_search_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  query text not null check (char_length(query) between 2 and 80),
  norm text not null check (char_length(norm) between 2 and 80),
  used_at timestamptz not null default now(),
  unique (user_id, norm)
);
create index food_search_history_user on public.food_search_history(user_id, used_at desc);
alter table public.food_search_history enable row level security;
create policy "own rows" on public.food_search_history for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────── Favoriten ─────────────
-- food_key wie bei user_food_portions (food:<uuid>, ean:<barcode>, basic:<name>), weil Grunddaten
-- keine Zeile in public.foods haben. `food` ist ein Snapshot (Name, Marke, Nährwerte je 100, Portionen).
create table public.food_favorites (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  food_key text not null check (char_length(food_key) between 3 and 140),
  food jsonb not null check (jsonb_typeof(food) = 'object' and pg_column_size(food) < 8000),
  created_at timestamptz not null default now(),
  primary key (user_id, food_key)
);
alter table public.food_favorites enable row level security;
create policy "own rows" on public.food_favorites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────── Aktivitäten (manuell) ─────────────
-- IDs entstehen auf dem Gerät: doppeltes Antippen oder Wiederholen legt keinen zweiten Eintrag an.
create table public.activity_logs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  logged_date date not null,
  kind text not null check (kind in ('walk','run','bike','strength','other','steps')),
  label text check (char_length(label) <= 60),
  duration_min int check (duration_min between 1 and 1440),
  distance_km numeric(6,2) check (distance_km > 0 and distance_km <= 500),
  steps int check (steps between 1 and 200000),
  kcal numeric(7,1) check (kcal >= 0 and kcal <= 10000),
  kcal_method text check (kcal_method in ('user','met')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kcal is null or kcal_method is not null)
);
create index activity_logs_user_date on public.activity_logs(user_id, logged_date);
create trigger activity_logs_updated before update on public.activity_logs for each row execute function public.set_updated_at();
alter table public.activity_logs enable row level security;
create policy "own rows" on public.activity_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────── Tagesnotizen ─────────────
create table public.day_notes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  note_date date not null,
  body text check (char_length(body) <= 2000),
  wellbeing smallint check (wellbeing between 1 and 5),
  hunger smallint check (hunger between 1 and 5),
  energy smallint check (energy between 1 and 5),
  digestion smallint check (digestion between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, note_date)
);
create trigger day_notes_updated before update on public.day_notes for each row execute function public.set_updated_at();
alter table public.day_notes enable row level security;
create policy "own rows" on public.day_notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Wasser: Einträge korrigieren statt löschen und neu anlegen.
create index if not exists water_logs_user_created on public.water_logs(user_id, logged_date, created_at);

-- ───────────── Suche ─────────────
-- Suchtext ohne Groß/Klein, Umlaute und Akzente: „Hahnchen“ findet „Hähnchen“.
create or replace function public.food_search_text(brand text, name text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select replace(pg_catalog.lower(pg_catalog.translate(coalesce(brand, '') || ' ' || coalesce(name, ''),
    'ÄÖÜäöüÉÈÊËéèêëÁÀÂáàâÍÌÎíìîÓÒÔóòôÚÙÛúùûÇçÑñ', 'AOUaouEEEEeeeeAAAaaaIIIiiiOOOoooUUUuuuCcNn')), 'ß', 'ss')
$$;
create index if not exists foods_search_norm on public.foods using gin (public.food_search_text(brand, name) extensions.gin_trgm_ops);

/*
 * Treffer der geteilten Datenbank, seitenweise. Jedes Suchwort muss vorkommen (Reihenfolge egal),
 * lange Wörter werden gekürzt („gekochter“ findet „gekocht“). Ohne Treffer: Ähnlichkeitssuche für Tippfehler.
 * Rang: ganzer Suchtext enthalten, Spotter-Grunddaten, Beliebtheit in Open Food Facts, kurzer Name.
 */
create or replace function catalog_private.shared_search(q text, p_limit int, p_offset int)
returns table(food uuid, rank_no bigint) language plpgsql stable security definer
set search_path = pg_catalog, extensions
set pg_trgm.word_similarity_threshold = 0.45 as $$
declare
  norm text := trim(public.food_search_text(null, left(q, 80)));
  conds text := '';
  t text;
  n int := 0;
begin
  if length(norm) < 2 or norm ~ '[%_\\]' then return; end if;
  for t in select x from regexp_split_to_table(norm, '[^[:alnum:]]+') x where length(x) >= 2 loop
    n := n + 1;
    exit when n > 6;
    if length(t) >= 7 then t := left(t, length(t) - 2);
    elsif length(t) >= 5 then t := left(t, length(t) - 1);
    end if;
    conds := conds || format(' and public.food_search_text(f.brand, f.name) ilike %L', '%' || t || '%');
  end loop;
  if n = 0 then return; end if;
  return query execute format(
    'select f.id, row_number() over (order by
        (public.food_search_text(f.brand, f.name) ilike %L) desc,
        (f.source = ''spotter_curated'') desc,
        f.off_popularity desc nulls last, length(f.name), f.id)
     from public.foods f where f.owner_id is null %s
     order by 2 limit %s offset %s',
    '%' || norm || '%', conds, greatest(1, least(p_limit, 60)), greatest(0, least(p_offset, 600)));
  if not found and p_offset = 0 and length(norm) >= 4 then
    return query select f.id, row_number() over (order by word_similarity(norm, public.food_search_text(f.brand, f.name)) desc, f.off_popularity desc nulls last, f.id)
      from public.foods f
      where f.owner_id is null and norm <% public.food_search_text(f.brand, f.name)
      order by 2 limit greatest(1, least(p_limit, 30));
  end if;
end $$;
revoke all on function catalog_private.shared_search(text, int, int) from public, anon;
grant execute on function catalog_private.shared_search(text, int, int) to authenticated, service_role;

/*
 * Lebensmittelsuche für die App: eigene Lebensmittel (nur erste Seite) und geteilte Datenbank.
 * security invoker: eigene Lebensmittel nur über RLS.
 */
create or replace function public.search_foods(term text, p_limit int default 25, p_offset int default 0)
returns setof public.foods language plpgsql stable security invoker set search_path = pg_catalog as $$
declare norm text := trim(public.food_search_text(null, left(term, 80)));
begin
  if length(norm) < 2 or length(term) > 80 or norm ~ '[%_\\]' then return; end if;
  if p_offset = 0 then
    return query select f.* from public.foods f
      where f.owner_id = (select auth.uid()) and public.food_search_text(f.brand, f.name) ilike '%' || replace(norm, ' ', '%') || '%'
      order by length(f.name) limit 15;
  end if;
  return query select f.* from catalog_private.shared_search(term, p_limit, p_offset) m
    join lateral (select * from public.foods where id = m.food and owner_id is null limit 1) f on true order by m.rank_no;
end $$;
revoke all on function public.search_foods(text, int, int) from public, anon;
grant execute on function public.search_foods(text, int, int) to authenticated, service_role;
