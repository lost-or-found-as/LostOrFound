-- T1.9GV: «Mine dyr». An owner registers one or more pets in advance, with photos and chip number,
-- so a lost case can be filled in at once when a pet goes missing.
--   pets        one row per pet, visible to its owner only.
--   pet_photos  up to three photos per pet, stored as report-images/pets/<pet id>/<file>. They are
--               copied into a case when the owner makes one; the case and the pet are independent.
-- Server only (RLS on, no policies). Deleting the account deletes both. Repeatable.

create table if not exists public.pets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  species text not null,
  breed text,
  color text,
  secondary_color text,
  temperament text,
  description text,
  chip_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pets_name_check check (char_length(name) between 1 and 40),
  constraint pets_species_check check (species in ('DOG', 'CAT', 'BIRD', 'RABBIT', 'SMALL_PET', 'REPTILE', 'HORSE', 'OTHER_PET')),
  constraint pets_breed_check check (breed is null or char_length(breed) between 1 and 60),
  constraint pets_temperament_check check (temperament is null or temperament in ('SHY', 'CALM')),
  constraint pets_description_check check (description is null or char_length(description) between 1 and 500),
  constraint pets_chip_check check (chip_number is null or char_length(chip_number) between 4 and 40)
);
create index if not exists pets_user on public.pets (user_id, created_at);
alter table public.pets enable row level security;
revoke all on table public.pets from anon, authenticated;

create table if not exists public.pet_photos (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists pet_photos_path_unique on public.pet_photos (path);
create index if not exists pet_photos_pet on public.pet_photos (pet_id, created_at);
alter table public.pet_photos enable row level security;
revoke all on table public.pet_photos from anon, authenticated;
