-- T1.9CB: glasses and sunglasses match each other.
-- A tester lost brown Ray-Ban glasses (GLASSES) and another registered found brown/black Oakley
-- sunglasses (SUNGLASSES): no match, because the two items were in no shared group (level 0 is
-- never a candidate). They are now "near" (level 2, like ring and wedding ring), and a glasses
-- case is "related" (level 1) to both.
-- Repeatable: the function is replaced with the same groups plus the two new rows, and the
-- refresh below only recalculates matches for active glasses cases.

create or replace function public.object_compatibility_level(a text, b text)
returns integer
language sql
immutable
set search_path to 'public', 'extensions'
as $$
  with k as (select public.canonical_item_key(a) as a, public.canonical_item_key(b) as b)
  select case
    when k.a is null or k.b is null then 1
    when k.a = k.b then 3
    when k.a like 'OTHER%' or k.b like 'OTHER%' or k.a = 'CUSTOM' or k.b = 'CUSTOM' then 1
    else coalesce((
      select max(g.level)
      from (values
        -- near (2)
        (2, array['RING','WEDDING_RING','ENGAGEMENT_RING']),
        (2, array['WATCH','SMARTWATCH','FITNESS_TRACKER','HEART_RATE_MONITOR','SMART_RING']),
        (2, array['HEADPHONES','EARBUDS','SINGLE_EARBUD','CHARGING_CASE']),
        (2, array['SWEATER','HOODIE','CARDIGAN','FLEECE_JACKET']),
        (2, array['JACKET','RAIN_JACKET','DOWN_JACKET','FLEECE_JACKET','BLAZER']),
        (2, array['CAMERA','ACTION_CAMERA']),
        (2, array['BACKPACK','HIKING_BACKPACK','SCHOOL_BAG']),
        (2, array['GYM_BAG','TRAVEL_BAG']),
        (2, array['HANDBAG','SHOULDER_BAG','WAIST_BAG']),
        (2, array['BICYCLE','E_BIKE']),
        (2, array['SCOOTER','E_SCOOTER']),
        (2, array['ACCESS_CARD','ACCESS_TAG','CHARGING_TAG']),
        (2, array['NECKLACE','PENDANT']),
        (2, array['MUSICAL_INSTRUMENT','GUITAR','VIOLIN','INSTRUMENT_CASE']),
        (2, array['WATER_BOTTLE','THERMOS']),
        (2, array['SCARF','NECK_GAITER']),
        (2, array['STROLLER','STROLLER_FOOTMUFF']),
        (2, array['WALLET','CARD_HOLDER']),
        -- T1.9CB: glasses and sunglasses are easily registered as each other.
        (2, array['GLASSES','SUNGLASSES']),
        -- related (1)
        (1, array['KEYS','CAR_KEYS']),
        (1, array['RING','SMART_RING']),
        (1, array['HELMET','BIKE_HELMET','MOTORCYCLE_HELMET']),
        (1, array['SWEATER','HOODIE','CARDIGAN','FLEECE_JACKET','JACKET','VEST']),
        (1, array['JACKET','RAIN_JACKET','DOWN_JACKET','FLEECE_JACKET','BLAZER','VEST','KIDS_RAINWEAR']),
        (1, array['SHOES','SNEAKERS','BOOTS','SANDALS']),
        (1, array['TENNIS_RACKET','PADEL_RACKET','BADMINTON_RACKET']),
        (1, array['HAT','CAP','BRIMMED_HAT','HEADBAND']),
        (1, array['TOY','STUFFED_TOY','DOLL','RC_VEHICLE']),
        (1, array['GYM_BAG','TRAVEL_BAG','SUITCASE','TOILETRY_BAG']),
        (1, array['WATER_BOTTLE','THERMOS','BABY_BOTTLE']),
        (1, array['GLASSES','SUNGLASSES','GLASSES_CASE'])
      ) as g(level, items)
      where k.a = any(g.items) and k.b = any(g.items)
    ), 0)
  end
  from k;
$$;

-- Active glasses cases are matched again with the new groups (NEW matches are recalculated;
-- confirmed matches are not touched by the refresh).
do $$
declare r record;
begin
  for r in
    select id from public.reports
    where upper(coalesce(subcategory_key, '')) in ('GLASSES', 'SUNGLASSES', 'GLASSES_CASE')
      and coalesce(status, 'ACTIVE') = 'ACTIVE' and closed_at is null and archived_at is null and deleted_at is null
  loop
    begin
      perform public.refresh_matches_for_report(r.id);
    exception when others then
      raise notice 'refresh skipped for %: %', r.id, sqlerrm;
    end;
  end loop;
end;
$$;
