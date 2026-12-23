-- 0027_order_creation_restriction.sql
-- Order creation restriction (forward-only).
--
-- Orders must be created ONLY through the accepted-quote path: accept_quote
-- (SECURITY DEFINER, owned by postgres, bypasses RLS) or the service role.
-- The previous `orders_insert` policy granted INSERT to `authenticated` with
-- WITH CHECK account_manageable(account_id), which let a Manager insert an Order
-- directly for a managed account -- bypassing the accepted-quote/version
-- requirement. No application code inserts Orders directly (verified: only
-- accept_quote / the definer does). Dropping this policy means an authenticated
-- user cannot create an Order directly; the definer accept_quote path is
-- unaffected (definer bypasses RLS). service_role retains access via its RLS
-- bypass and is not used for direct order inserts by the app.

drop policy if exists orders_insert on public.orders;