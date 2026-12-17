-- T1.9FE: «why did I get this?» on an area alert. For each place of the alert: its middle, how far
-- it reaches from there, and the viewer's own alert area that it reaches (if any), by the same rule
-- as geo_alert_qualifying_users. An alert from before places (T1.9BG) counts as one place.
-- The server rounds the middles (about 1 km) before they leave it; the case's exact spot stays
-- private. Read only; server only.
-- Repeatable: create or replace, grants set again.

create or replace function public.geo_alert_viewer_places(p_campaign_id uuid, p_user_id uuid)
returns table (
  place_index integer,
  center_lat double precision,
  center_lng double precision,
  extent_m double precision,
  watch_area_id uuid,
  watch_area_name text,
  watch_source_type text,
  watch_area_type text,
  watch_lat double precision,
  watch_lng double precision,
  watch_radius_m integer
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with c as (
    select id, places, geometry, radius_m
    from public.geo_alert_campaigns
    where id = p_campaign_id
  ),
  p as (
    select (e.ord - 1)::integer as idx,
           public.geo_alert_places_geography(jsonb_build_array(e.place)) as g,
           0 as r
    from c
    cross join lateral jsonb_array_elements(c.places) with ordinality as e(place, ord)
    where jsonb_typeof(c.places) = 'array' and jsonb_array_length(c.places) > 0
    union all
    select 0, c.geometry, coalesce(c.radius_m, 0)
    from c
    where (c.places is null or jsonb_typeof(c.places) <> 'array' or jsonb_array_length(c.places) = 0)
      and c.geometry is not null
  ),
  shaped as (
    select p.idx, p.g, p.r, st_centroid(p.g::geometry) as mid
    from p
    where p.g is not null
  )
  select s.idx,
         st_y(s.mid),
         st_x(s.mid),
         s.r + coalesce((
           select max(st_distance(s.mid::geography, (d).geom::geography))
           from st_dumppoints(s.g::geometry) d
         ), 0),
         m.id,
         m.name,
         m.source_type,
         m.area_type,
         case when m.area_type = 'CIRCLE' then st_y(m.center::geometry) end,
         case when m.area_type = 'CIRCLE' then st_x(m.center::geometry) end,
         case when m.area_type = 'CIRCLE' then m.radius_m end
  from shaped s
  left join lateral (
    select w.id, w.name, w.source_type, w.area_type, w.center, w.radius_m
    from public.notification_watch_areas w
    where w.user_id = p_user_id
      and w.active = true
      and (w.expires_at is null or w.expires_at > now())
      and case
            when w.area_type = 'POLYGON' then st_dwithin(w.boundary, s.g, s.r)
            else st_dwithin(w.center, s.g, w.radius_m + s.r)
          end
    order by (w.source_type = 'CURRENT_LOCATION'), w.updated_at desc
    limit 1
  ) m on true
  order by s.idx;
$$;

revoke all on function public.geo_alert_viewer_places(uuid, uuid) from public, anon, authenticated;
grant execute on function public.geo_alert_viewer_places(uuid, uuid) to service_role;
