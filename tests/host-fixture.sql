-- Only the Supabase-specific objects referenced by migration 002.
create role anon;
create role authenticated;
create publication supabase_realtime;
create schema storage;
create table storage.objects(bucket_id text);
alter table storage.objects enable row level security;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
