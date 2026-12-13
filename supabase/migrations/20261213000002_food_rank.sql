-- Only IDs of shared foods. Private foods are searched separately under RLS.
create schema if not exists catalog_private;
grant usage on schema catalog_private to authenticated, service_role;
create or replace function catalog_private.shared_matches(q text)
returns table(food uuid, rank_no bigint) language plpgsql stable security definer
set search_path = pg_catalog, extensions as $$
declare pattern text;
begin
 q:=lower(left(trim(q),80));
 if length(q)<2 or q ~ '[%_\\]' then return; end if;
 select string_agg('%'||part||'%', '') into pattern from regexp_split_to_table(q,'[[:space:]]+') part;
 if length(q)<3 then
 return query select f.id, 1::bigint from public.foods f where f.owner_id is null and (f.brand ilike q||'%' or f.name ilike q||'%') limit 35;
 return;
 end if;
 return query select a.id,row_number() over () from (
 select f.id from public.foods f where f.owner_id is null and (coalesce(f.brand,'')||' '||f.name) ilike pattern
 order by (f.source='spotter_curated') desc,(lower(f.brand)=q or lower(f.name)=q) desc nulls last,f.off_popularity desc nulls last,length(f.name),f.id limit 60) a;
 if not found and length(q)>=4 then
 return query select a.id,row_number() over () from (
 select f.id from public.foods f where f.owner_id is null and
 ((coalesce(f.brand,'')||' '||f.name) ilike '%'||left(q,3)||'%' or (coalesce(f.brand,'')||' '||f.name) ilike '%'||right(q,3)||'%')
 and word_similarity(q,coalesce(f.brand,'')||' '||f.name)>=0.42
 order by word_similarity(q,coalesce(f.brand,'')||' '||f.name) desc,f.off_popularity desc nulls last limit 30) a;
 end if;
end $$;
revoke all on function catalog_private.shared_matches(text) from public,anon;
grant execute on function catalog_private.shared_matches(text) to authenticated,service_role;
create or replace function public.find_food_de(term text)
returns setof public.foods language plpgsql stable security invoker set search_path = pg_catalog as $$
begin
 if length(trim(term))<2 or length(term)>80 or term ~ '[%_\\]' then return; end if;
 return query select f.* from public.foods f where f.owner_id=(select auth.uid()) and (coalesce(f.brand,'')||' '||f.name) ilike '%'||replace(term,' ','%')||'%' limit 10;
 return query select f.* from catalog_private.shared_matches(term) m join lateral (select * from public.foods where id=m.food and owner_id is null limit 1) f on true order by m.rank_no;
end $$;
