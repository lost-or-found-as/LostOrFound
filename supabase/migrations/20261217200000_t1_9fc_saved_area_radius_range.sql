-- T1.9FC: saved alert areas accept any whole radius from 100 m to 10 km (radius stepper in the app),
-- not only 250 m, 500 m, 1, 3, 5 and 10 km. Existing areas are all inside the new range.
-- Repeatable: the check is dropped and added again. Run before the server deploy.

alter table public.notification_watch_areas
  drop constraint if exists notification_watch_areas_radius_m_check;

alter table public.notification_watch_areas
  add constraint notification_watch_areas_radius_m_check check (
    (area_type = 'CIRCLE' and radius_m between 100 and 10000)
    or (area_type = 'POLYGON' and radius_m = 1)
  );
