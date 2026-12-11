-- T1.9DT: an area alert pushes to at most 1 500 people, the nearest first. This function gives the
-- distance from the middle of the alert to each listed watch area (a circle's centre, an area's
-- middle), so the server can sort. Read only; server only.
-- Repeatable: replace function, grants set again.

create or replace function public.geo_alert_watch_area_distances(p_campaign_id uuid, p_watch_area_ids uuid[])
returns table (watch_area_id uuid, distance_m double precision)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select wa.id,
         st_distance(
           coalesce(wa.center, st_centroid(wa.boundary::geometry)::geography),
           st_centroid(c.geometry::geometry)::geography
         )
    from public.notification_watch_areas wa
    join public.geo_alert_campaigns c on c.id = p_campaign_id
   where wa.id = any(p_watch_area_ids)
     and c.geometry is not null;
$$;

revoke execute on function public.geo_alert_watch_area_distances(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.geo_alert_watch_area_distances(uuid, uuid[]) to service_role;
