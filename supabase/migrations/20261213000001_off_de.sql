-- Only public OFF rows. Personal foods and diary snapshots are never modified.
alter table public.foods add column if not exists off_serving numeric(7,2),
  add column if not exists off_popularity int, add column if not exists off_snapshot text;
create index if not exists food_portions_parent on public.food_portions(food_id);
create index if not exists foods_personal_barcode on public.foods(owner_id,barcode) where owner_id is not null;
create or replace function public.import_off_de(batch jsonb, snapshot text)
returns int language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
 if jsonb_array_length(batch)>3000 or snapshot !~ '^[a-f0-9]{64}$' then raise exception 'invalid batch'; end if;
 insert into public.foods as old(source,source_ref,barcode,name,brand,basis,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,saturated_fat_g,salt_g,off_serving,off_popularity,data_quality,license,fetched_at,off_snapshot)
 select 'open_food_facts',r->>0,r->>0,r->>1,r->>2,r->>3,(r->>4)::numeric,(r->>5)::numeric,(r->>6)::numeric,(r->>7)::numeric,(r->>8)::numeric,(r->>9)::numeric,(r->>10)::numeric,(r->>11)::numeric,(r->>12)::numeric,(r->>13)::int,'unverified','ODbL 1.0 (Open Food Facts)',now(),snapshot
 from jsonb_array_elements(batch) r
 on conflict(barcode) where owner_id is null and barcode is not null do update set
 name=excluded.name,brand=excluded.brand,basis=excluded.basis,kcal=excluded.kcal,protein_g=excluded.protein_g,carbs_g=excluded.carbs_g,fat_g=excluded.fat_g,fiber_g=excluded.fiber_g,sugar_g=excluded.sugar_g,saturated_fat_g=excluded.saturated_fat_g,salt_g=excluded.salt_g,off_serving=excluded.off_serving,off_popularity=excluded.off_popularity,off_snapshot=snapshot,fetched_at=now(),data_quality='unverified'
 where old.source='open_food_facts' and old.owner_id is null and old.off_snapshot is distinct from snapshot;
 get diagnostics n = row_count;
 return n;
end $$;
revoke all on function public.import_off_de(jsonb,text) from public,anon,authenticated;
grant execute on function public.import_off_de(jsonb,text) to service_role;
create or replace function public.find_food_de(term text)
returns setof public.foods language plpgsql stable security invoker set search_path = public,extensions,pg_catalog as $$
declare
 q text := left(trim(term),80);
 pattern text;
begin
 if length(q)<2 or q ~ '[%_\\]' then return; end if;
 select string_agg('%'||part||'%', '') into pattern from regexp_split_to_table(q,'[[:space:]]+') part;
 if length(q)<3 then
 return query select f.* from public.foods f where f.brand ilike q||'%' or f.name ilike q||'%' limit 35;
 return;
 end if;
 return query select f.* from public.foods f
 where (coalesce(f.brand,'')||' '||f.name) ilike pattern
 order by (f.owner_id is not null) desc,(lower(f.brand)=lower(q) or lower(f.name)=lower(q)) desc nulls last, f.off_popularity desc nulls last, length(f.name),f.id limit 60;
 if not found and length(q)>=4 then
 return query select f.* from public.foods f
 where (coalesce(f.brand,'')||' '||f.name) %> q
 order by word_similarity(q,coalesce(f.brand,'')||' '||f.name) desc,f.off_popularity desc nulls last limit 30;
 end if;
end $$;
revoke all on function public.find_food_de(text) from public,anon;
grant execute on function public.find_food_de(text) to authenticated, service_role;
create index if not exists foods_gtin_lookup on public.foods(barcode) where barcode is not null;
