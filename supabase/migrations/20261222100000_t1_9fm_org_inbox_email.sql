-- T1.9FM: e-mail to an organization's members when an owner writes in the shared inbox.
-- At most one e-mail per conversation until someone in the organization has read it:
-- last_notified_at is compared with last_read_at. A row can now exist before anyone has read
-- the conversation, so last_read_at may be empty.
-- email_notify lets a member be left out of these e-mails (on by default).
-- Repeatable: safe to run more than once.

alter table public.organization_inbox_reads add column if not exists last_notified_at timestamptz;
alter table public.organization_inbox_reads alter column last_read_at drop not null;
alter table public.organization_inbox_reads alter column last_read_at drop default;

alter table public.organization_members add column if not exists email_notify boolean not null default true;
