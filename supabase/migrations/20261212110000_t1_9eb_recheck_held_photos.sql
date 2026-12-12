-- T1.9EB: from 3 to 12 December 2026 the photo check held 25 ordinary JPEG photos with reason
-- OTHER. The answer was most likely cut short (60 tokens) or wrapped in extra words, and an
-- unreadable answer holds the photo. The server now reads such answers and allows a longer reply.
-- These photos go back to «not checked yet», so the hourly check looks at them again, silently
-- (the catch-up never sends notices). Only photos whose file still exists are touched, and only
-- in that window, so running this again changes nothing new.
update public.report_images ri
set moderation_status = null,
    moderation_reason = null,
    moderation_checked_at = null
where ri.moderation_status = 'HELD'
  and ri.moderation_reason = 'OTHER'
  and ri.moderation_checked_at >= timestamptz '2026-12-03 00:00:00+00'
  and ri.moderation_checked_at <  timestamptz '2026-12-13 00:00:00+00'
  and exists (
    select 1
    from storage.objects o
    where o.name = case
      when ri.path like 'reports/%' then ri.path
      else substr(ri.path, length(split_part(ri.path, '/', 1)) + 2)
    end
  );
