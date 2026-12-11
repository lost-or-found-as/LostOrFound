-- T1.9DP: where people drop off in registration. Counts per day, flow and step only: no user,
-- no device, no case. Only the server (service role) writes; the daily report reads.
-- Repeatable: create if not exists, replace function, grants set again.

create table if not exists public.funnel_daily (
  day date not null,
  flow text not null,
  step text not null,
  count integer not null default 0,
  primary key (day, flow, step)
);

alter table public.funnel_daily enable row level security;
revoke all on table public.funnel_daily from anon, authenticated;
grant select, insert, update, delete on table public.funnel_daily to service_role;

create or replace function public.bump_funnel(p_flow text, p_step text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_flow not in ('register_lost', 'register_found') then
    raise exception 'unknown funnel flow %', p_flow;
  end if;
  if p_step not in ('open', 'what', 'where', 'submit', 'missing', 'done', 'fail') then
    raise exception 'unknown funnel step %', p_step;
  end if;
  insert into public.funnel_daily (day, flow, step, count)
  values ((now() at time zone 'Europe/Oslo')::date, p_flow, p_step, 1)
  on conflict (day, flow, step) do update set count = public.funnel_daily.count + 1;
end;
$$;

revoke execute on function public.bump_funnel(text, text) from public, anon, authenticated;
grant execute on function public.bump_funnel(text, text) to service_role;
