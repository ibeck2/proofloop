const c=new(require('pg').Client)()
;(async()=>{await c.connect()
await c.query(`
create schema if not exists extensions; create extension if not exists pgcrypto schema extensions;
create schema if not exists storage;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb->>'role' $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb $$;
grant usage on schema auth,storage,public,extensions to authenticated,anon,service_role;
alter default privileges in schema public grant select,insert,update,delete on tables to authenticated,anon,service_role;
alter default privileges in schema public grant usage on sequences to authenticated,anon,service_role;
create role supabase_storage_admin login;
grant all on schema storage to supabase_storage_admin;
grant authenticated,anon,service_role to supabase_storage_admin;
`)
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>c.end())
