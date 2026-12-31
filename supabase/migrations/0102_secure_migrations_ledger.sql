-- 0102_secure_migrations_ledger.sql
-- G0.3 hardening: deny client roles access to the migration ledger.
--
-- Applies to the test/dev project only (apply_mig.mjs enforces the test ref).
-- Before: RLS disabled, no policies, and anon/authenticated held broad table
-- privileges (INSERT/UPDATE/DELETE/TRUNCATE...). The ledger is a control table,
-- not application data.
--
-- After: RLS enabled, no policies for anon/authenticated (deny-by-default), and
-- all table privileges revoked from those roles. postgres/service_role retain
-- maintenance access (both are privileged and BYPASSRLS).

alter table public.migrations_applied enable row level security;

revoke all on table public.migrations_applied from anon, authenticated;
revoke all on table public.migrations_applied from public;

comment on table public.migrations_applied is
  'Forward-only migration ledger (test/dev). Deny-by-default for anon/authenticated; maintenance access via postgres/service_role only.';