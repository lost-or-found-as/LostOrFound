-- T1.9GM: the admin can review held photos. A held photo is either released (shown to others)
-- or kept hidden; both mark it as reviewed, so it leaves the admin list. Repeatable.
alter table public.report_images add column if not exists admin_decision text;
alter table public.report_images add column if not exists admin_reviewed_at timestamptz;
alter table public.report_images add column if not exists admin_reviewed_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.report_images'::regclass and conname = 'report_images_admin_decision_check') then
    alter table public.report_images add constraint report_images_admin_decision_check
      check (admin_decision is null or admin_decision in ('RELEASED', 'KEPT'));
  end if;
end $$;

create index if not exists report_images_held_unreviewed on public.report_images (moderation_checked_at desc)
  where moderation_status = 'HELD' and admin_reviewed_at is null;
