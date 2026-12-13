with menu(brand,name,grams,kcal,p,c,f) as (values
('KFC','Classic Zinger Burger',200,490,27,46,22),
('Subway','Chicken Teriyaki',227,270,22,38,3.3),
('Subway','Plant-based Chicken Teriyaki',227,289,19,42,4.3),
('Subway','Tuna',227,334,20,37,12),
('Subway','Italian B.M.T.',217,369,21,36,16)
), created as (
insert into public.foods (source,source_ref,brand,name,kcal,protein_g,carbs_g,fat_g,data_quality,fetched_at)
select 'spotter_curated',case when m.brand='KFC' then 'https://static.kfc.de/pdf/ALLERGENE.pdf#page=10' else 'https://www.subway.com/de-de/media/emea/europe/germany/nutrition/2026/nutrition-information.pdf' end,m.brand,m.name,100.0*m.kcal/grams,100.0*p/grams,100.0*c/grams,100.0*f/grams,'unverified',now()
from menu m where not exists(select 1 from public.foods x where x.owner_id is null and lower(x.brand)=lower(m.brand) and lower(x.name)=lower(m.name))
returning id,brand,name)
insert into public.food_portions(food_id,label,unit,grams,is_estimate)
select id,'1 Portion','portion',grams,false from created join menu using(brand,name);
