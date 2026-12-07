-- Eigene Portionen je Lebensmittel (z. B. „1 Scoop = 30 g“ für ein Proteinpulver aus Open Food Facts).
-- Gemeinsame Lebensmittel bleiben unverändert; die Portion gehört nur der Person, die sie anlegt.
-- food_key verweist bewusst nicht per Fremdschlüssel: Treffer aus Open Food Facts oder den lokalen
-- Grunddaten haben nicht immer eine Zeile in public.foods (Schlüssel: food:<uuid>, ean:<barcode>, basic:<name>).
-- Nur additiv.

create table public.user_food_portions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  food_key text not null check (char_length(food_key) between 3 and 140),
  label text not null check (char_length(label) between 1 and 40),
  grams numeric(7,2) not null check (grams > 0 and grams <= 5000),
  created_at timestamptz not null default now(),
  unique (user_id, food_key, label)
);
create index user_food_portions_user on public.user_food_portions(user_id);
alter table public.user_food_portions enable row level security;
create policy "own rows" on public.user_food_portions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
