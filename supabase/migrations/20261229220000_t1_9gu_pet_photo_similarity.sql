-- T1.9GU: on a match between two animal cases the server compares the first photo of each side
-- once with an AI model. The answer is only a hint for both parties; it never changes the match
-- score or order. HIGH, SOME and LOW are shown; UNKNOWN (the model could not tell) is not.
-- photo_similarity_checked_at is the last try, so the background job does not ask again at once
-- when a side has no photo yet. Repeatable.
alter table public.matches add column if not exists photo_similarity text;
alter table public.matches add column if not exists photo_similarity_checked_at timestamptz;
alter table public.matches add column if not exists photo_similarity_attempts smallint not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'matches_photo_similarity_check') then
    alter table public.matches add constraint matches_photo_similarity_check
      check (photo_similarity is null or photo_similarity in ('HIGH', 'SOME', 'LOW', 'UNKNOWN'));
  end if;
end $$;

create index if not exists matches_photo_similarity_pending on public.matches (photo_similarity_checked_at nulls first, created_at)
  where photo_similarity is null;
