-- T1.9CJ: when a case was solved (closed through a match or a sighting), so the owner can share
-- the good news («Kom hjem») with the same link. Cases closed for other reasons stay without it.
-- Repeatable.
alter table public.reports add column if not exists solved_at timestamptz;
