-- T1.9FF: the push token check on live_activity_tokens used the regex {16,400}. Postgres allows at
-- most 255 in a repetition count, so every save with a push token failed with 2201B «invalid
-- regular expression: invalid repetition count(s)» (Render log 17.12 21:15, Sentry breadcrumb
-- LIVE_REGISTER_FAILED). The lock screen activity was started, but never got updates by push.
-- Same rule as before, written so Postgres accepts it: hex only, 16 to 400 characters.
-- Repeatable: the check is dropped and added again. No server change; can run at any time.

alter table public.live_activity_tokens
  drop constraint if exists live_activity_tokens_token_check;

alter table public.live_activity_tokens
  add constraint live_activity_tokens_token_check check (
    push_token is null
    or (push_token ~ '^[0-9a-fA-F]+$' and char_length(push_token) between 16 and 400)
  );
