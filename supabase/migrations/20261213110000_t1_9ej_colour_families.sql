-- T1.9EJ: colour families in matching (tester 12.12: white and beige counted as a conflict).
-- Same colour still gives +6. A neighbouring colour (white-beige, blue-navy, red-burgundy ...) or
-- multicolour, patterned or other no longer gives -6; only clearly different colours do.
-- Repeatable: the helper and the matching function are replaced; nothing else in the function
-- changes (T1.9DZ found 180 days, T1.9DI historic area, T1.9DW animal area).

create or replace function public.report_colors_related(a1 text, a2 text, b1 text, b2 text)
returns boolean
language sql
immutable
set search_path to 'public', 'extensions'
as $$
  with a(c) as (select lower(x) from unnest(array[a1, a2]) x where x is not null and x <> '' and lower(x) <> 'unknown'),
       b(c) as (select lower(x) from unnest(array[b1, b2]) x where x is not null and x <> '' and lower(x) <> 'unknown'),
       near(x, y) as (values
         ('white','beige'),('white','gray'),('white','silver'),('beige','brown'),('beige','gold'),('beige','yellow'),
         ('brown','bronze'),('brown','olive'),('blue','navy'),('blue','light-blue'),('blue','turquoise'),
         ('light-blue','turquoise'),('navy','black'),('red','burgundy'),('red','pink'),('red','orange'),
         ('pink','purple'),('purple','burgundy'),('green','olive'),('green','camo'),('olive','camo'),
         ('green','turquoise'),('yellow','gold'),('yellow','orange'),('orange','bronze'),('gold','bronze'),
         ('gray','silver'),('gray','black'))
  select not exists (select 1 from a) or not exists (select 1 from b)
    or exists (
      select 1 from a, b
      where a.c = b.c
         or a.c in ('multicolor','patterned','other') or b.c in ('multicolor','patterned','other')
         or exists (select 1 from near where (near.x = a.c and near.y = b.c) or (near.x = b.c and near.y = a.c))
    );
$$;
revoke execute on function public.report_colors_related(text, text, text, text) from public, anon, authenticated;
grant execute on function public.report_colors_related(text, text, text, text) to service_role;

create or replace function public.refresh_matches_for_report(p_report_id uuid, p_candidate_limit integer default 50, p_max_distance_m integer default 3000, p_max_age_days integer default 30, p_min_score integer default 65, p_time_buffer_hours integer default 48)
returns void
language plpgsql
set search_path = public, extensions
    AS $$
declare r public.reports%rowtype; opposite public.report_type;
begin
  select * into r from public.reports where id=p_report_id;
  if not found then raise exception 'report % not found',p_report_id; end if;
  if coalesce(r.status,'ACTIVE')<>'ACTIVE' or r.closed_at is not null or r.archived_at is not null or r.deleted_at is not null or (r.visible_until is not null and r.visible_until<=now()) then return; end if;
  opposite:=case when r.type='LOST' then 'FOUND' else 'LOST' end;
  with candidates as (
    select o.id other_id,o.subcategory_key other_subcategory_key,
      public.object_compatibility_level(r.subcategory_key,o.subcategory_key) object_level,
      public.report_identifier_relation(r.id,o.id) identifier_relation,
      case
        when r.type='LOST' and jsonb_array_length(coalesce(r.search_areas,'[]'::jsonb))>0 then public.report_search_area_distance_m(r.id,o.lat,o.lng)
        when r.type='FOUND' and jsonb_array_length(coalesce(o.search_areas,'[]'::jsonb))>0 then public.report_search_area_distance_m(o.id,r.lat,r.lng)
        else st_distance(r.location,o.location)
      end distance_m,
      case when r.type='LOST' then coalesce(r.radius_m,r.search_radius_m,r.area_radius_m,r.location_radius_m) else coalesce(o.radius_m,o.search_radius_m,o.area_radius_m,o.location_radius_m) end lost_radius_m,
      case
        when r.type='LOST' and jsonb_array_length(coalesce(r.search_areas,'[]'::jsonb))>0 then public.report_search_area_contains(r.id,o.lat,o.lng)
        when r.type='FOUND' and jsonb_array_length(coalesce(o.search_areas,'[]'::jsonb))>0 then public.report_search_area_contains(o.id,r.lat,r.lng)
        else st_dwithin(r.location,o.location,greatest(least(p_max_distance_m,coalesce(case when r.type='LOST' then coalesce(r.radius_m,r.search_radius_m,r.area_radius_m,r.location_radius_m) else coalesce(o.radius_m,o.search_radius_m,o.area_radius_m,o.location_radius_m) end,p_max_distance_m)),case when public.report_has_long_term_watch(case when r.type='LOST' then r.id else o.id end) then 1000 else 0 end,public.animal_match_radius_m(case when r.type='LOST' then r.category else o.category end,case when r.type='LOST' then r.subcategory_key else o.subcategory_key end))+150)
      end within_search_area,
      abs(extract(epoch from (coalesce(case when r.type='LOST' then r.occurred_at else o.occurred_at end,case when r.type='LOST' then r.created_at else o.created_at end,now())-coalesce(case when r.type='LOST' then o.created_at else r.created_at end,now()))))/86400.0 days_apart,
      greatest(similarity(coalesce(r.title,''),coalesce(o.title,'')),similarity(coalesce(r.description,''),coalesce(o.description,''))) text_sim,
      case when public.report_colors_overlap(r.color,r.secondary_color,o.color,o.secondary_color) then 1 else 0 end color_match,
      case when r.color is not null and o.color is not null and lower(r.color)<>'unknown' and lower(o.color)<>'unknown'
             and not public.report_colors_related(r.color,r.secondary_color,o.color,o.secondary_color) then 1 else 0 end color_conflict,
      public.report_has_long_term_watch(case when r.type='LOST' then r.id else o.id end) lost_long_term,
      case when r.brand is not null and o.brand is not null and lower(r.brand)=lower(o.brand) then 1 else 0 end brand_match
    from public.reports o
    where o.type=opposite and o.user_id<>r.user_id and coalesce(o.status,'ACTIVE')='ACTIVE' and o.closed_at is null and o.archived_at is null and o.deleted_at is null
      and (o.visible_until is null or o.visible_until>now()) and r.location is not null and o.location is not null
      and public.object_compatibility_level(r.subcategory_key,o.subcategory_key)>0
      and (
        (case when opposite='FOUND' then coalesce(o.created_at,now()) else coalesce(o.occurred_at,o.created_at,now()) end)>=now()-make_interval(days=>case when opposite='FOUND' then greatest(p_max_age_days,180) else p_max_age_days end)
        or (opposite='LOST' and public.report_has_long_term_watch(o.id))
      )
      and coalesce(case when r.type='LOST' then r.occurred_at else o.occurred_at end,case when r.type='LOST' then r.created_at else o.created_at end,now())<=coalesce(case when r.type='LOST' then o.created_at else r.created_at end,now())+make_interval(hours=>p_time_buffer_hours)
      and (
        public.report_identifier_relation(r.id,o.id)=1
        or (r.type='LOST' and jsonb_array_length(coalesce(r.search_areas,'[]'::jsonb))>0 and public.report_search_area_contains(r.id,o.lat,o.lng))
        or (r.type='FOUND' and jsonb_array_length(coalesce(o.search_areas,'[]'::jsonb))>0 and public.report_search_area_contains(o.id,r.lat,r.lng))
        or (jsonb_array_length(coalesce(case when r.type='LOST' then r.search_areas else o.search_areas end,'[]'::jsonb))=0 and st_dwithin(r.location,o.location,greatest(least(p_max_distance_m,coalesce(case when r.type='LOST' then coalesce(r.radius_m,r.search_radius_m,r.area_radius_m,r.location_radius_m) else coalesce(o.radius_m,o.search_radius_m,o.area_radius_m,o.location_radius_m) end,p_max_distance_m)),case when public.report_has_long_term_watch(case when r.type='LOST' then r.id else o.id end) then 1000 else 0 end,public.animal_match_radius_m(case when r.type='LOST' then r.category else o.category end,case when r.type='LOST' then r.subcategory_key else o.subcategory_key end))+150))
      )
    order by (public.report_identifier_relation(r.id,o.id)=1) desc, distance_m nulls last limit p_candidate_limit
  ), scored as (
    select *,(within_search_area or identifier_relation=1) within_radius,
      (10+case object_level when 3 then 40 when 2 then 28 when 1 then 14 else 0 end
       +case when distance_m<=100 then 25 when distance_m<=250 then 22 when distance_m<=500 then 18 when distance_m<=1000 then 12 when within_search_area then 6 else 0 end
       +case when days_apart<=1 then 15 when days_apart<=3 then 10 when days_apart<=7 then 6 when lost_long_term then 6 else 0 end
       +case when text_sim>=0.5 then 10 when text_sim>=0.3 then 5 else 0 end+color_match*6-color_conflict*6+brand_match*7+case when identifier_relation=1 then 40 else 0 end)::int score,
      jsonb_build_array(
        jsonb_build_object('k','identifier_match','v',identifier_relation),jsonb_build_object('k','category','v',r.category),jsonb_build_object('k','subcategory_current','v',r.subcategory_key),jsonb_build_object('k','subcategory_other','v',other_subcategory_key),jsonb_build_object('k','object_match_level','v',object_level),jsonb_build_object('k','subcategory_match','v',case when object_level=3 then 1 else 0 end),jsonb_build_object('k','distance_m','v',round(distance_m)::int),jsonb_build_object('k','lost_radius_m','v',coalesce(round(lost_radius_m)::int,null)),jsonb_build_object('k','within_radius','v',within_search_area),jsonb_build_object('k','multi_area','v',jsonb_array_length(coalesce(case when r.type='LOST' then r.search_areas else (select search_areas from public.reports where id=other_id) end,'[]'::jsonb))>0),jsonb_build_object('k','outside_radius_m','v',case when within_search_area then 0 else coalesce(round(distance_m)::int,0) end),jsonb_build_object('k','days_apart','v',round(days_apart,1)),jsonb_build_object('k','text_sim','v',round(text_sim::numeric,2)),jsonb_build_object('k','color_match','v',color_match),jsonb_build_object('k','color_conflict','v',color_conflict),jsonb_build_object('k','brand_match','v',brand_match),jsonb_build_object('k','time_buffer_hours','v',p_time_buffer_hours),jsonb_build_object('k','long_term','v',lost_long_term)
      ) reasons
    from candidates
  )
  , kept as (
    insert into public.matches(lost_id,found_id,score,reasons,status)
    select case when r.type='LOST' then r.id else other_id end,case when r.type='FOUND' then r.id else other_id end,score,reasons,'NEW'::public.match_status
    from scored where score>=case when lost_long_term then least(p_min_score,55) else p_min_score end and within_radius=true and identifier_relation>=0
    on conflict(lost_id,found_id) do update set score=excluded.score,reasons=excluded.reasons
    returning id
  )
  -- NEW matches that no longer qualify are removed; kept rows keep their created_at.
  delete from public.matches m
  where (m.lost_id=r.id or m.found_id=r.id) and m.status='NEW' and m.id not in (select id from kept);
end;$$;
