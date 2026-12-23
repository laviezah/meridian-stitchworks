-- 0029_order_update_restriction.sql
-- Order update restriction (forward-only).
--
-- An accepted Order's commercial agreement (account_id, quote_id, quote_version_id,
-- total) and its identity/timestamp columns must be immutable. The previous
-- `orders_update` policy granted UPDATE to `authenticated` (WITH CHECK
-- account_manageable(account_id)) and table/column UPDATE grants covered EVERY
-- column, so a Manager of an account could rewrite the accepted total, quote
-- version or customer account -- changing the original commercial agreement.
-- No application code updates Orders currently (only accept_quote/definer creates
-- them), so restricting writes loses no existing functionality; authorized
-- operational status transitions are preserved.
--
-- Enforcement (database, not frontend):
--   1. Column privileges: revoke table/column UPDATE on commercial/identity columns
--      from authenticated/anon; grant UPDATE(status) only. Authenticated users
--      therefore cannot touch the commercial fields (permission denied).
--   2. BEFORE UPDATE trigger raises if a non-privileged context (not
--      postgres/service_role/a definer) changes a commercial field -- defense in
--      depth and an invariant that survives future grant widening. Trusted server
--      contexts (postgres/service_role, incl. a scoped definer operation) remain
--      able to perform legitimate server-side corrections.
--   3. The `orders_update` RLS policy is retained for row access: manageable
--      accounts (Admin/assigned Manager) may update the operational `status`;
--      customers (visible but not manageable) and other managers are denied.

-- 1. Column-level immutability of the commercial agreement + identity/timestamps.
revoke update on public.orders from authenticated, anon;
revoke update (account_id, quote_id, quote_version_id, total, id, created_at, updated_at)
  on public.orders from authenticated, anon;
grant update (status) on public.orders to authenticated;

-- 2. Trigger: commercial fields immutable for non-privileged contexts.
create or replace function public.orders_immutable_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if new.account_id is distinct from old.account_id
     or new.quote_id is distinct from old.quote_id
     or new.quote_version_id is distinct from old.quote_version_id
     or new.total is distinct from old.total then
    if current_user not in ('postgres', 'service_role') then
      raise exception 'orders: commercial-agreement fields (account_id, quote_id, quote_version_id, total) are immutable; use a scoped server operation'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_immutable_guard on public.orders;
create trigger orders_immutable_guard
  before update on public.orders
  for each row execute function public.orders_immutable_guard();