-- T1.9CM: more items that are easily registered as each other match.
-- After T1.9CB (glasses and sunglasses) all 201 catalog items were reviewed for look-alikes:
--   near (2):    tablet and e-reader; ski pole and trekking pole.
--   related (1): ski goggles, sunglasses and swim goggles; shirt and T-shirt; dress and skirt;
--                trousers and shorts; headphones and hearing protection; hearing aid and earbuds;
--                trekking pole and walking aid; bracelet and fitness tracker; keys, car keys,
--                access tag and tracker tag (often on the same key ring); memory card and
--                external drive; laptop bag, briefcase and shoulder bag; baby blanket and soft
--                toy; drone and drone accessory.
-- Repeatable: the function is replaced with all earlier groups plus the new rows, and the refresh
-- below only recalculates matches for active cases with one of the affected items.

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
        -- T1.9CM: items that are easily registered as each other.
        (2, array['TABLET','E_READER']),
        (2, array['SKI_POLE','TREKKING_POLE']),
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
        (1, array['GLASSES','SUNGLASSES','GLASSES_CASE']),
        -- T1.9CM: look alike or are often found together.
        (1, array['GOGGLES','SUNGLASSES','SWIM_GOGGLES']),
        (1, array['SHIRT','T_SHIRT']),
        (1, array['DRESS','SKIRT']),
        (1, array['TROUSERS','SHORTS']),
        (1, array['HEADPHONES','HEARING_PROTECTION']),
        (1, array['HEARING_AID','EARBUDS','SINGLE_EARBUD']),
        (1, array['TREKKING_POLE','WALKING_AID']),
        (1, array['BRACELET','FITNESS_TRACKER']),
        (1, array['KEYS','CAR_KEYS','ACCESS_TAG','TRACKER_TAG']),
        (1, array['MEMORY_CARD','EXTERNAL_DRIVE']),
        (1, array['LAPTOP_BAG','DOCUMENT_BRIEFCASE','SHOULDER_BAG']),
        (1, array['BABY_BLANKET','STUFFED_TOY']),
        (1, array['DRONE','DRONE_ACCESSORY'])
      ) as g(level, items)
      where k.a = any(g.items) and k.b = any(g.items)
    ), 0)
  end
  from k;
$$;

-- Active cases with an affected item are matched again with the new groups (NEW matches are
-- recalculated; confirmed matches are not touched by the refresh).
do $$
declare r record;
begin
  for r in
    select id from public.reports
    where public.canonical_item_key(subcategory_key) in (
      'TABLET', 'E_READER', 'SKI_POLE', 'TREKKING_POLE', 'GOGGLES', 'SUNGLASSES', 'SWIM_GOGGLES', 'SHIRT',
      'T_SHIRT', 'DRESS', 'SKIRT', 'TROUSERS', 'SHORTS', 'HEADPHONES', 'HEARING_PROTECTION', 'HEARING_AID',
      'EARBUDS', 'SINGLE_EARBUD', 'WALKING_AID', 'BRACELET', 'FITNESS_TRACKER', 'KEYS', 'CAR_KEYS', 'ACCESS_TAG',
      'TRACKER_TAG', 'MEMORY_CARD', 'EXTERNAL_DRIVE', 'LAPTOP_BAG', 'DOCUMENT_BRIEFCASE', 'SHOULDER_BAG', 'BABY_BLANKET', 'STUFFED_TOY',
      'DRONE', 'DRONE_ACCESSORY'
    )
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
