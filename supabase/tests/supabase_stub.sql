-- Test-only stand-in for the parts of Supabase the migration relies on
-- (auth.users, auth.uid(), anon/authenticated roles). Never run in production.
-- Minimal stand-in for what Supabase provides.
do $$ begin create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
-- Match current hosted Supabase projects: tables and functions created by the
-- migration role are NOT granted to the API roles automatically, so the
-- migrations must grant what the app needs explicitly.
alter default privileges in schema public revoke execute on functions from public;
