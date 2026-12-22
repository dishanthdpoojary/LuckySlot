begin;
-- Set this role's password separately. Use the schema owner only for migrations.
create role lucky_runtime login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema lucky,public to lucky_runtime;
grant select on all tables in schema lucky to lucky_runtime;
grant insert,update on lucky.admin_users,lucky.admin_sessions,lucky.member_sessions,
 lucky.campaigns,lucky.bookings,lucky.booking_tokens,lucky.rate_limits to lucky_runtime;
grant update on lucky.settings to lucky_runtime;
grant insert on lucky.tokens,lucky.draw_results,lucky.activity_logs to lucky_runtime;
-- PostgreSQL requires an UPDATE privilege for SELECT FOR UPDATE.
grant update(number) on lucky.tokens to lucky_runtime;
grant delete on lucky.campaigns,lucky.rate_limits to lucky_runtime;
grant usage on all sequences in schema lucky to lucky_runtime;
grant select,insert,update,delete on public.public_token_state,public.campaign_state to lucky_runtime;
do $$ declare t text;
begin
 for t in select tablename from pg_tables where schemaname='lucky' loop
 execute format('create policy app_access on lucky.%I for all to lucky_runtime using(true) with check(true)',t);
 end loop;
end $$;
create policy app_access on public.public_token_state for all to lucky_runtime using(true) with check(true);
create policy app_access on public.campaign_state for all to lucky_runtime using(true) with check(true);
commit;
