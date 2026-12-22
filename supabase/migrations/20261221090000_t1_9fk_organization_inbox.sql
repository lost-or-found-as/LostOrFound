-- T1.9FK: the business portal's shared inbox.
-- organization_message_authors: which member wrote a message the organization's account sent,
-- so the portal can show «Hotel Fjordutsikt (Ida)». The owner in the app sees only the organization.
-- organization_inbox_reads: when the organization last read a conversation (shared by all members),
-- for the unread count in the menu.
-- Repeatable: safe to run more than once.

create table if not exists public.organization_message_authors (
  message_id uuid primary key references public.messages(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists organization_message_authors_org_idx on public.organization_message_authors(organization_id);

create table if not exists public.organization_inbox_reads (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  read_by uuid references auth.users(id) on delete set null,
  primary key (organization_id, match_id)
);

alter table public.organization_message_authors enable row level security;
alter table public.organization_inbox_reads enable row level security;
revoke all on public.organization_message_authors, public.organization_inbox_reads from anon, authenticated;
grant all on public.organization_message_authors, public.organization_inbox_reads to service_role;
