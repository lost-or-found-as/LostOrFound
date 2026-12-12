-- T1.9EF: the recheck after T1.9EB still held photos with reason OTHER, because the model's answer
-- stopped at the token limit before or inside the JSON (stop_reason max_tokens in the 12.12 log).
-- The server now allows 1 024 tokens. Photos held as OTHER on 12 and 13 December whose file still
-- exists go back to «not checked yet», and the hourly check looks at them again, silently.
-- Only that window is touched, so running this again changes nothing new.
update public.report_images ri
set moderation_status = null,
    moderation_reason = null,
    moderation_checked_at = null
where ri.moderation_status = 'HELD'
  and ri.moderation_reason = 'OTHER'
  and ri.moderation_checked_at >= timestamptz '2026-12-12 00:00:00+00'
  and ri.moderation_checked_at <  timestamptz '2026-12-14 00:00:00+00'
  and exists (
    select 1
    from storage.objects o
    where o.name = case
      when ri.path like 'reports/%' then ri.path
      else substr(ri.path, length(split_part(ri.path, '/', 1)) + 2)
    end
  );
