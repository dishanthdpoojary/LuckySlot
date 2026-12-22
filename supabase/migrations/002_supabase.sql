begin;
revoke all on schema lucky from anon,authenticated;
revoke all on all tables in schema lucky from anon,authenticated;
revoke all on public.public_token_state,public.campaign_state from anon,authenticated;
grant select on public.public_token_state,public.campaign_state to anon,authenticated;
create policy safe_status on public.public_token_state for select to anon,authenticated using(true);
create policy safe_state on public.campaign_state for select to anon,authenticated using(true);
alter publication supabase_realtime add table public.public_token_state,public.campaign_state;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('lucky-items','lucky-items',false,5242880,array['image/webp']);
-- Reads and writes go through authorized server routes. Keep other bucket policies scoped.
create policy isolate_lucky_items on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id<>'lucky-items') with check(bucket_id<>'lucky-items');
commit;
