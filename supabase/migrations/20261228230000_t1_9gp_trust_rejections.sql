-- T1.9GP: when a helper first answers «Stemmer ikke» on a control question, the time is kept, so
-- the server can see an account that is turned down in several chats (possible fishing). Repeatable.
alter table public.control_questions add column if not exists rejected_at timestamptz;
create index if not exists control_questions_owner_rejected on public.control_questions (owner_id, rejected_at)
  where rejected_at is not null;
