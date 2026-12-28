-- T1.9GJ: protection against people who "fish" for valuables with a vague lost case.
-- Before the chat opens for a found item (every category except pets), the owner describes
-- something that does not show in the photo. The finder reads it and decides: approve (the match
-- is confirmed and the chat opens), reject (the owner may try again) or flag (rejected and the
-- admins are told). The server alone reads and writes this table.
-- Repeatable: safe to run more than once.

create table if not exists public.match_claims (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  found_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  finder_id uuid not null references auth.users(id) on delete cascade,
  detail text not null,
  status text not null default 'PENDING',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'match_claims_detail_length') then
    alter table public.match_claims add constraint match_claims_detail_length check (char_length(detail) between 5 and 500);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'match_claims_status_check') then
    alter table public.match_claims add constraint match_claims_status_check check (status in ('PENDING', 'APPROVED', 'REJECTED', 'FLAGGED'));
  end if;
end $$;

create index if not exists match_claims_match_idx on public.match_claims (match_id, created_at desc);
create index if not exists match_claims_owner_idx on public.match_claims (owner_id, created_at desc);
-- One open claim per match at a time.
create unique index if not exists match_claims_one_pending on public.match_claims (match_id) where status = 'PENDING';

alter table public.match_claims enable row level security;
revoke all on public.match_claims from anon, authenticated;
