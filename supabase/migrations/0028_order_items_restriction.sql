-- 0028_order_items_restriction.sql
-- Order line-item restriction (forward-only). Extends 0027 to order line items.
--
-- Orders AND their line items must be created/modified only via accept_quote
-- (SECURITY DEFINER, bypasses RLS) or the service role. The previous
-- order_items_insert / order_items_update policies granted INSERT/UPDATE to
-- `authenticated` (WITH CHECK account_manageable), letting a Manager add or modify
-- order line items directly on a manageable Order -- bypassing the accepted-quote
-- lineage (the same class of bypass that 0027 closed on `orders`).
--
-- No application code writes order_items directly (verified: only accept_quote /
-- the definer creates them; the RLS suite cleans up via the service client, which
-- bypasses RLS). Dropping these authenticated policies means an authenticated user
-- cannot create or modify order line items; the definer accept_quote path is
-- unaffected (definer bypasses RLS).

drop policy if exists order_items_insert on public.order_items;
drop policy if exists order_items_update on public.order_items;
drop policy if exists order_items_delete on public.order_items;