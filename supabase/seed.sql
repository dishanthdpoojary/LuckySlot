-- Optional fixture for a disposable DEMO database only. Upload your item first.
-- The dummy number is deliberately unsuitable for real messaging.
begin;
do $$
declare c lucky.campaigns; b uuid;
begin
 select * into strict c from lucky.campaigns where mode='DEMO' and state='OPEN' and token_count>=2 for update;
 if exists(select from lucky.bookings where campaign_id=c.id) then raise exception 'Empty demo campaign required';end if;
 insert into lucky.bookings(reference,request_id,campaign_id,member_name,phone)
 values('LS-'||upper(left(gen_random_uuid()::text,8)),gen_random_uuid(),c.id,'Example Member','+916000000000') returning id into b;
 insert into lucky.booking_tokens(campaign_id,booking_id,token_id,expires_at)
 select c.id,b,id,now()+interval '30 minutes' from lucky.tokens where campaign_id=c.id and number in (1,2) order by number;
 insert into lucky.activity_logs(actor,action,detail) values('Setup','Sample reservations added',c.id::text);
end $$;
commit;
