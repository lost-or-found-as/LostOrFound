-- T1.9CG: push rules.
-- notifications.push_sent_at / push_skipped: when a push went out for a notice, or why it did not
-- (daily cap, quiet hours, chat already notified, switched off). The server counts these for the
-- daily cap and the chat and match spacing.
-- push_installations.time_zone: the phone's IANA time zone, for quiet hours (22–07 local time).
-- push_preferences: the user's switches for three kinds of push. Missing row = all on.
-- Only the server reads and writes these (service role). Repeatable.

alter table public.notifications add column if not exists push_sent_at timestamptz;
alter table public.notifications add column if not exists push_skipped text;
create index if not exists notifications_user_push_sent
  on public.notifications (user_id, push_sent_at desc)
  where push_sent_at is not null;
create index if not exists notifications_new_match_unread
  on public.notifications (created_at desc)
  where type = 'NEW_MATCH' and read_at is null;

alter table public.push_installations add column if not exists time_zone text;
alter table public.push_installations drop constraint if exists push_installations_time_zone_check;
alter table public.push_installations
  add constraint push_installations_time_zone_check
  check (time_zone is null or (char_length(time_zone) between 1 and 64 and time_zone ~ '^[A-Za-z0-9_+/-]+$'));

create table if not exists public.push_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  matches boolean not null default true,
  nearby boolean not null default true,
  bonus boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.push_preferences enable row level security;
revoke all on table public.push_preferences from anon, authenticated;

-- Match notices that exist before the rules count as already pushed, so the first run of the
-- match push job does not send a push for every open case at once. A notice that grows later
-- (more matches) gets a newer created_at from the trigger and is pushed then.
update public.notifications
set push_sent_at = created_at
where type = 'NEW_MATCH' and push_sent_at is null and push_skipped is null;
