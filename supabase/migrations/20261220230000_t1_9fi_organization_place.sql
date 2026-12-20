-- T1.9FI: where an organization keeps its lost property (an address and its point). Found items
-- registered in the portal are placed there, so they match lost cases nearby.
-- Repeatable: add column if not exists, checks dropped and added again.

alter table public.organizations add column if not exists address text;
alter table public.organizations add column if not exists lat double precision;
alter table public.organizations add column if not exists lng double precision;

alter table public.organizations drop constraint if exists organizations_place_check;
alter table public.organizations add constraint organizations_place_check check (
  (lat is null and lng is null)
  or (lat between -90 and 90 and lng between -180 and 180)
);
alter table public.organizations drop constraint if exists organizations_address_check;
alter table public.organizations add constraint organizations_address_check check (address is null or char_length(address) <= 200);
