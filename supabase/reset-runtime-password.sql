-- Optional recovery for an unknown or exposed lucky_runtime password.
-- Run in the owner's SQL Editor only when intentionally rotating this role.
-- Existing connection strings using this role must be updated.
create or replace function pg_temp.lucky_reset_runtime()
returns text language plpgsql as $$
declare
  pwd text := replace(gen_random_uuid()::text, '-', '');
begin
  execute format('alter role lucky_runtime password %L', pwd);
  return pwd;
end;
$$;
select pg_temp.lucky_reset_runtime() as new_runtime_password;
