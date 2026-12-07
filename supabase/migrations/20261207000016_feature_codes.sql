-- Freischaltcodes für einzelne Funktionen (zuerst: Foto-Erfassung).
-- Nur additive Änderungen. Codes und Freischaltungen schreibt nur der Server bzw. die Einlöse-Funktion.

create table public.feature_codes (
  code text primary key check (code = upper(code) and char_length(code) between 4 and 40),
  feature text not null check (feature in ('meal_scan')),
  max_redemptions int check (max_redemptions > 0),
  redeemed_count int not null default 0,
  valid_until timestamptz,
  active boolean not null default true,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
comment on table public.feature_codes is 'Freischaltcodes je Funktion. Nicht für Nutzer lesbar; Anlegen im SQL-Editor (siehe docs/MEAL_SCAN.md).';
alter table public.feature_codes enable row level security; -- keine Policies: nur service_role

create table public.feature_unlocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (feature in ('meal_scan')),
  code text references public.feature_codes(code) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, feature)
);
alter table public.feature_unlocks enable row level security;
create policy "own select" on public.feature_unlocks for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.feature_unlocks from anon, authenticated;

-- Code einlösen (atomar, serverseitig geprüft)
create or replace function public.redeem_feature_code(p_code text)
returns table (feature text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_code public.feature_codes%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_code from public.feature_codes c where c.code = upper(trim(p_code)) for update;
  if not found or not v_code.active or (v_code.valid_until is not null and v_code.valid_until < now()) then
    raise exception 'invalid_code';
  end if;
  if exists (select 1 from public.feature_unlocks u where u.user_id = v_uid and u.feature = v_code.feature) then
    raise exception 'already_unlocked';
  end if;
  if v_code.max_redemptions is not null and v_code.redeemed_count >= v_code.max_redemptions then
    raise exception 'code_exhausted';
  end if;
  insert into public.feature_unlocks(user_id, feature, code) values (v_uid, v_code.feature, v_code.code);
  update public.feature_codes c set redeemed_count = c.redeemed_count + 1 where c.code = v_code.code;
  return query select v_code.feature;
end $$;
revoke all on function public.redeem_feature_code(text) from public, anon;
grant execute on function public.redeem_feature_code(text) to authenticated;
