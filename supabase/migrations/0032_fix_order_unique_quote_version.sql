-- 0032_fix_order_unique_quote_version.sql
-- Change orders unique constraint from quote_id to quote_version_id to allow
-- replacement orders on the same quote (different accepted versions).

BEGIN;

-- Drop the old unique constraint
ALTER TABLE public.orders DROP CONSTRAINT order_one_per_quote;

-- Add new unique constraint on quote_version_id (each accepted version creates exactly one order)
ALTER TABLE public.orders ADD CONSTRAINT order_one_per_quote_version UNIQUE (quote_version_id);

COMMIT;