-- T1.9DL: weekly status for case owners. Counts per case per day, numbers only, never who:
--   views      = the other party opened a match with this case in the app
--   link_opens = the shared page (/s/<token>) was opened in a browser (bots left out on the server)
-- Nearby reach is counted from the nearby notices that already exist, so it needs no column.
-- Only the server (service role) reads and writes; the app asks the server.
-- Repeatable: create if not exists, replace function, grants set again.

create table if not exists public.report_daily_stats (
  report_id uuid not null references public.reports(id) on delete cascade,
  day date not null,
  views integer not null default 0,
  link_opens integer not null default 0,
  primary key (report_id, day)
);

alter table public.report_daily_stats enable row level security;
revoke all on table public.report_daily_stats from anon, authenticated;
grant select, insert, update, delete on table public.report_daily_stats to service_role;

create or replace function public.bump_report_stat(p_report_id uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_kind not in ('view', 'link_open') then
    raise exception 'unknown stat kind %', p_kind;
  end if;
  insert into public.report_daily_stats (report_id, day, views, link_opens)
  values (
    p_report_id,
    (now() at time zone 'Europe/Oslo')::date,
    case when p_kind = 'view' then 1 else 0 end,
    case when p_kind = 'link_open' then 1 else 0 end
  )
  on conflict (report_id, day) do update
    set views = public.report_daily_stats.views + excluded.views,
        link_opens = public.report_daily_stats.link_opens + excluded.link_opens;
end;
$$;

revoke execute on function public.bump_report_stat(uuid, text) from public, anon, authenticated;
grant execute on function public.bump_report_stat(uuid, text) to service_role;
