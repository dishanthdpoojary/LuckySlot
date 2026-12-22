-- Run once in the Supabase SQL editor after 001, 002 and 003.
-- Preserve historical test records, without promoting them to live entries.
begin;
alter table lucky.campaigns drop constraint if exists campaigns_mode_check;
alter table lucky.campaigns add constraint campaigns_mode_check
  check (mode in ('FREE','MANUAL','DEMO'));
commit;
