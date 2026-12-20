-- Explicit table privileges for the API roles.
--
-- Older Supabase projects granted every new table in `public` to anon and
-- authenticated automatically; newer projects do not, which left the site
-- with "permission denied for table ..." in production. Row-Level Security
-- (enabled on every table) still decides which rows each role can see or
-- change; these grants only let the requests reach RLS at all.

-- Signed-out visitors: read only (RLS limits them to public data).
grant select on all tables in schema public to anon;

-- Signed-in users: RLS policies decide what each tier may read and write.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Server-side jobs that use the service role.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- TRUNCATE skips RLS; the API never needs it.
revoke truncate on all tables in schema public from anon, authenticated;

-- Same rules for tables added by later migrations.
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
