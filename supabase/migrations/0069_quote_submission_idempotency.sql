-- 0069_quote_submission_idempotency.sql
-- Forward-only (test project meridian-test). Per-account idempotency for quote
-- submission so duplicate clicks / retries / interrupted requests cannot create
-- duplicate quote_requests. The client sends a stable idempotency key per draft;
-- the DB enforces one quote_request per (account_id, idempotency_key).
--
-- NOTE: the test project's migration ledger (supabase_migrations_schema.migrations /
-- schema_migrations) is absent, so this is applied forward-only via psql with
-- idempotent statements (IF NOT EXISTS); the ledger is NOT repaired by assumption.
alter table public.quote_requests
  add column if not exists idempotency_key text;

create unique index if not exists quote_requests_idem_uq
  on public.quote_requests (account_id, idempotency_key)
  where idempotency_key is not null;