-- T1.9FG: organizations for the business portal (hotels, schools, shopping centres), first part.
-- An organization owns its cases through its own account user (account_user_id): found reports,
-- matches and conversations then work exactly as for any user. Staff are members who act through
-- the server's /org routes, which check membership; registered_by keeps which member registered a
-- case. Invitations are stored as a hash of the token, never the token itself.
-- Server only: RLS on, no policies, no grants to anon or authenticated.
-- Repeatable: every step checks what already exists.

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'OTHER',
  account_user_id uuid not null unique references auth.users(id) on delete restrict,
  status text not null default 'ACTIVE',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_name_check check (char_length(name) between 2 and 80),
  constraint organizations_kind_check check (kind in ('HOTEL', 'SCHOOL', 'SHOPPING_CENTRE', 'TRANSPORT', 'VENUE', 'OTHER')),
  constraint organizations_status_check check (status in ('ACTIVE', 'PAUSED'))
);

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'STAFF',
  display_name text,
  created_at timestamptz not null default now(),
  constraint organization_members_role_check check (role in ('ADMIN', 'STAFF')),
  constraint organization_members_name_check check (display_name is null or char_length(display_name) between 1 and 60),
  constraint organization_members_unique unique (organization_id, user_id)
);
create index if not exists organization_members_user_idx on public.organization_members(user_id);

create table if not exists public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role text not null default 'STAFF',
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint organization_invites_role_check check (role in ('ADMIN', 'STAFF')),
  constraint organization_invites_email_check check (email = lower(email) and position('@' in email) > 1)
);
create index if not exists organization_invites_org_idx on public.organization_invites(organization_id);

alter table public.reports add column if not exists registered_by uuid references auth.users(id) on delete set null;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invites enable row level security;
revoke all on public.organizations, public.organization_members, public.organization_invites from anon, authenticated;
grant all on public.organizations, public.organization_members, public.organization_invites to service_role;
