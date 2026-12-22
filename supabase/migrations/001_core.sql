begin;
create schema lucky;
revoke all on schema lucky from public;
set local search_path=lucky,public;

create table admin_users (
 id uuid primary key default gen_random_uuid(), singleton boolean unique default true not null check(singleton),
 passhash text not null, version int not null default 1, changed_at timestamptz default now() not null
);
create table admin_sessions (
 hash text primary key, admin_id uuid not null references admin_users,
 expires_at timestamptz not null, revoked_at timestamptz
);
create table member_sessions (
 id uuid primary key default gen_random_uuid(), hash text unique not null,
 phone text not null check(phone ~ '^\+(91[6-9][0-9]{9}|9715[0-9]{8})$'),
 expires_at timestamptz not null, revoked_at timestamptz
);
create table settings (
 singleton boolean primary key default true check(singleton), owner text not null default '' check(owner='' or owner ~ '^\+[1-9][0-9]{7,14}$'),
 countries text[] not null default '{IN,AE}' check(cardinality(countries)>0 and countries <@ array['IN','AE']),
 minutes int not null default 30 check(minutes between 1 and 10080), expiry boolean not null default true,
 limit_tokens int not null default 10 check(limit_tokens between 1 and 100),
 limit_pending int not null default 3 check(limit_pending between 1 and 100),
 announcement varchar(300) not null default '', booking_text varchar(300) not null default 'Hello, I would like to confirm my reservation.',
 confirmation_text varchar(300) not null default 'Hello, here is an update on your booking.',
 version int not null default 1
);
insert into settings default values;
create table campaigns (
 id uuid primary key default gen_random_uuid(), name varchar(100) not null check(length(trim(name))>0),
 description varchar(600) not null default '', image_key text not null check(length(image_key)>0),
 token_count int not null check(token_count between 1 and 2000),
 state text not null default 'DRAFT' check(state in ('DRAFT','OPEN','PAUSED','CLOSED','DRAWN','ARCHIVED')),
 draw_date date, mode text not null check(mode in ('DEMO','FREE')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),version int not null default 1
);
create unique index one_current on campaigns ((true)) where state not in ('DRAFT','ARCHIVED');
create table tokens (
 id uuid primary key default gen_random_uuid(), campaign_id uuid not null references campaigns on delete cascade,
 number int not null check(number between 1 and 2000),unique(campaign_id,number), unique(campaign_id,id)
);
create table bookings (
 id uuid primary key default gen_random_uuid(), reference text unique not null, request_id uuid unique not null,
 campaign_id uuid not null references campaigns, guest_session_id uuid references member_sessions,
 member_name varchar(70) not null check(length(trim(member_name))>0), phone text not null check(phone ~ '^\+(91[6-9][0-9]{9}|9715[0-9]{8})$'),
 consent boolean not null default false, created_at timestamptz not null default now(), version int not null default 1,
 unique(campaign_id,id)
);
create index by_session on bookings(guest_session_id,created_at);
create index by_contact on bookings(campaign_id,phone);
create index by_name on bookings(campaign_id,lower(member_name));
create table booking_tokens (
 id uuid primary key default gen_random_uuid(),campaign_id uuid not null, booking_id uuid not null, token_id uuid not null,
 foreign key(campaign_id,booking_id) references bookings(campaign_id,id),
 foreign key(campaign_id,token_id) references tokens(campaign_id,id),
 status text not null default 'Pending' check(status in ('Pending','Confirmed','Cancelled','Expired')),
 expires_at timestamptz, confirmed_at timestamptz, confirmed_by uuid references admin_users,
 reason varchar(240), created_at timestamptz not null default now(),updated_at timestamptz not null default now(), revision int not null default 1,
 check(status!='Confirmed' or (confirmed_at is not null and confirmed_by is not null and expires_at is null))
);
create unique index one_assignment on booking_tokens(token_id) where status in ('Pending','Confirmed');
create index by_expiry on booking_tokens(campaign_id,expires_at) where status='Pending';
create index by_booking on booking_tokens(booking_id);
create index by_status on booking_tokens(campaign_id,status);
create table draw_results (
 id uuid primary key default gen_random_uuid(),campaign_id uuid unique not null references campaigns,
 winner_token_id uuid not null,foreign key(campaign_id,winner_token_id) references tokens(campaign_id,id),
 snapshot int[] not null, candidate_count int not null check(candidate_count>0 and candidate_count=cardinality(snapshot)),
 display_name varchar(70) not null,consent boolean not null,drawn_by uuid not null references admin_users,
 created_at timestamptz not null default clock_timestamp()
);
create table activity_logs (
 id bigint generated always as identity primary key,admin_id uuid references admin_users,
 actor text not null,action text not null,detail text not null,at timestamptz not null default clock_timestamp()
);
create table rate_limits (key text primary key,hits int not null,until_at timestamptz not null);
create index rate_cleanup on rate_limits(until_at);
create function immutable_record() returns trigger language plpgsql as $$
begin raise exception 'Permanent record'; end $$;
create trigger fixed_number before update on tokens for each row execute function immutable_record();
create trigger permanent before update or delete on draw_results for each row execute function immutable_record();
create trigger permanent before update or delete on activity_logs for each row execute function immutable_record();
create function validate_result() returns trigger language plpgsql as $$
declare eligible int[];
begin
 perform 1 from lucky.campaigns where id=new.campaign_id and state='CLOSED' for update;
 if not found or exists(select from lucky.booking_tokens where campaign_id=new.campaign_id and status='Pending')
 then raise exception 'Draw not ready'; end if;
 select array_agg(t.number order by t.number) into eligible from lucky.tokens t
 join lucky.booking_tokens a on a.token_id=t.id where t.campaign_id=new.campaign_id and a.status='Confirmed';
 if new.snapshot is distinct from eligible or not exists(
   select from lucky.booking_tokens a join lucky.bookings b on b.id=a.booking_id
   where a.token_id=new.winner_token_id and a.campaign_id=new.campaign_id and a.status='Confirmed'
   and new.consent=b.consent and new.display_name=case when b.consent then b.member_name else 'Member •••' end)
 then raise exception 'Result does not match eligible snapshot';end if;
 return new;
end $$;
create trigger validate_draw before insert on draw_results for each row execute function validate_result();
create function guard_campaign() returns trigger language plpgsql as $$
begin
 if tg_op='DELETE' then
   if old.state!='DRAFT' then raise exception 'Only drafts can be removed'; end if;
   return old;
 end if;
 if new.state<>old.state and not (
    (old.state='DRAFT' and new.state='OPEN') or
    (old.state='OPEN' and new.state in ('PAUSED','CLOSED')) or
    (old.state='PAUSED' and new.state in ('OPEN','CLOSED')) or
    (old.state='CLOSED' and new.state='DRAWN' and exists(select from lucky.draw_results where campaign_id=old.id)) or
    (old.state='CLOSED' and new.state='ARCHIVED' and not exists(select from lucky.booking_tokens where campaign_id=old.id and status in ('Confirmed','Pending'))) or
    (old.state='DRAWN' and new.state='ARCHIVED')
 ) then raise exception 'Invalid campaign transition'; end if;
 if new.mode<>old.mode or old.state='ARCHIVED' or
   (old.state='DRAWN' and (new.state<>'ARCHIVED' or
    (to_jsonb(new)-array['state','updated_at','version'])<>(to_jsonb(old)-array['state','updated_at','version']))) then
    raise exception 'Final campaign'; end if;
 if new.token_count<old.token_count and exists(
   select from lucky.tokens t join lucky.booking_tokens a on t.id=a.token_id where t.campaign_id=old.id
   and t.number>new.token_count and a.status in ('Pending','Confirmed')) then raise exception 'Unsafe reduction'; end if;
 new.updated_at=clock_timestamp();new.version=old.version+1;return new;
end $$;
create trigger guard before update or delete on campaigns for each row execute function guard_campaign();

create table public.public_token_state (
 campaign_id uuid not null,number int not null check(number between 1 and 2000),
 status text not null check(status in ('Available','Pending','Confirmed')),primary key(campaign_id,number)
);
create table public.campaign_state (campaign_id uuid primary key,state text not null,version int not null);
create function guard_entry() returns trigger language plpgsql as $$
declare c lucky.campaigns;
begin
 if tg_op='DELETE' then raise exception 'Retain history'; end if;
 select * into c from lucky.campaigns where id=new.campaign_id for update;
 if c.state not in ('OPEN','PAUSED','CLOSED') or (tg_op='INSERT' and c.state<>'OPEN') then raise exception 'Campaign locked'; end if;
 if tg_op='UPDATE' and (old.campaign_id<>new.campaign_id or old.id<>new.id) then raise exception 'Immutable identity'; end if;
 if tg_table_name='booking_tokens' then
  if tg_op='UPDATE' then
   if old.token_id<>new.token_id or old.booking_id<>new.booking_id or old.status in ('Cancelled','Expired')
     or (old.status='Confirmed' and (new.status<>'Pending' or nullif(trim(new.reason),'') is null))
     or (old.status='Pending' and old.expires_at<=clock_timestamp() and new.status<>'Expired')
   then raise exception 'Stale assignment'; end if;
   new.updated_at=clock_timestamp();new.revision=old.revision+1;
  end if;
  if not exists(select from lucky.tokens where id=new.token_id and number<=c.token_count) then raise exception 'Invalid token'; end if;
 end if;
 return new;
end $$;
create trigger protect before insert or update or delete on booking_tokens for each row execute function guard_entry();
create trigger protect before insert or update or delete on bookings for each row execute function guard_entry();
create function project_assignment() returns trigger language plpgsql as $$
begin
 update public.public_token_state set status=case when new.status in ('Confirmed','Pending') then new.status else 'Available' end
 where campaign_id=new.campaign_id and number=(select number from lucky.tokens where id=new.token_id);
 return new;
end $$;
create trigger project after insert or update on booking_tokens for each row execute function project_assignment();
create function project_campaign() returns trigger language plpgsql as $$
begin
 insert into lucky.tokens(campaign_id,number) select new.id,n from generate_series(1,new.token_count)n on conflict do nothing;
 if new.state<>'DRAFT' then
  insert into public.campaign_state values(new.id,new.state,new.version)
  on conflict(campaign_id) do update set state=excluded.state,version=excluded.version;
  delete from public.public_token_state where campaign_id=new.id and (number>new.token_count or new.state='ARCHIVED');
  if new.state<>'ARCHIVED' then
   insert into public.public_token_state select new.id,n,'Available' from generate_series(1,new.token_count)n on conflict do nothing;
  end if;
 end if;
 return new;
end $$;
create trigger project after insert or update on campaigns for each row execute function project_campaign();
do $$ declare t text;
begin
 for t in select tablename from pg_tables where schemaname='lucky' loop
 execute format('alter table lucky.%I enable row level security',t);
 end loop;
end $$;
alter table public.public_token_state enable row level security;
alter table public.campaign_state enable row level security;
revoke all on all tables in schema lucky from public;
revoke all on all functions in schema lucky from public;
revoke all on public.public_token_state,public.campaign_state from public;
commit;
