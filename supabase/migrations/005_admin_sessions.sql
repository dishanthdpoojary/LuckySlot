-- Run once in the Supabase SQL editor after 001, 002, 003 and 004.
begin;
alter table lucky.admin_sessions
  add column if not exists id uuid not null default gen_random_uuid(),
  add column if not exists ip text not null default '',
  add column if not exists location text not null default '',
  add column if not exists os text not null default '',
  add column if not exists device_type text not null default '',
  add column if not exists browser text not null default '',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists last_seen_at timestamptz not null default now();
create unique index if not exists admin_sessions_id_key
  on lucky.admin_sessions(id);
create index if not exists admin_sessions_active_idx
  on lucky.admin_sessions(admin_id, expires_at)
  where revoked_at is null;
commit;
