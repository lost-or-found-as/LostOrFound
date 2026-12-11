-- T1.9DR: the finder's reward keeps its own currency, so the app can open in every country from day
-- one. The amount stays in minor units (reward_ore = amount × 100 in that currency, also for
-- currencies without decimals). The reward is only between the two people and is never converted.
-- Rewards set before this change were in Norwegian kroner.
-- Repeatable: add column if not exists, check constraint replaced, backfill only empty rows.

alter table public.reports add column if not exists reward_currency text;

alter table public.reports drop constraint if exists reports_reward_currency_format;
alter table public.reports add constraint reports_reward_currency_format
  check (reward_currency is null or reward_currency ~ '^[A-Z]{3}$');

update public.reports
   set reward_currency = 'NOK'
 where reward_currency is null and coalesce(reward_ore, 0) > 0;
