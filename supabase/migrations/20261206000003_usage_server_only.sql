-- Nutzungszähler nur noch serverseitig erhöhbar.
-- Vorher konnte ein angemeldeter Nutzer consume_usage mit selbst gewähltem Limit/Datum aufrufen
-- (kein Umgehen der Limits, aber beliebige Zählerzeilen). Jetzt: nur service_role, Nutzer-ID explizit.
drop function if exists public.consume_usage(text, int, date);

create or replace function public.consume_usage(p_user uuid, p_feature text, p_limit int, p_day date)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  if p_user is null then raise exception 'user_required'; end if;
  if p_feature !~ '^[a-z_]{1,40}$' then raise exception 'invalid_feature'; end if;
  insert into public.usage_counters(user_id, feature, period_date, count)
  values (p_user, p_feature, p_day, 1)
  on conflict (user_id, feature, period_date) do update set count = public.usage_counters.count + 1
  where public.usage_counters.count < p_limit
  returning count into v_count;
  if v_count is null then raise exception 'limit_reached'; end if;
  return v_count;
end $$;
revoke all on function public.consume_usage(uuid, text, int, date) from public, anon, authenticated;
grant execute on function public.consume_usage(uuid, text, int, date) to service_role;
