-- 0092_fix_order_total_reconcile_trigger.sql
-- Fixes the shared total-reconciliation trigger used by both order_items and orders.
-- The original function referenced new.order_id on the orders row, which raises
-- 42703 and aborts Direct/Repeat order creation. Resolve the parent id generically
-- from the trigger row JSON so the same function serves both tables.
--
-- Also grants the trusted service_role/postgres role execute on the private shared
-- creation operation used by accept_quote (which remains invoker/service-only).
-- Forward-only, test/dev only.

create or replace function public.order_total_reconcile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
  v_sum numeric(12,2);
  v_order_id uuid;
begin
  v_order_id := coalesce(
    (to_jsonb(new)->>'order_id')::uuid,
    (to_jsonb(old)->>'order_id')::uuid,
    (to_jsonb(new)->>'id')::uuid,
    (to_jsonb(old)->>'id')::uuid
  );
  if v_order_id is null then
    return null;
  end if;

  select * into v_order from public.orders o where o.id = v_order_id for update;
  if not found then
    return null;
  end if;

  if v_order.origin in ('direct','repeat') then
    select coalesce(sum(oi.amount), 0) into v_sum
      from public.order_items oi where oi.order_id = v_order.id;
    if v_sum is distinct from v_order.total then
      raise exception 'Direct/Repeat order total (%) does not equal line-item sum (%).', v_order.total, v_sum
        using errcode = '23514';
    end if;
  end if;
  return null;
end;
$$;

-- accept_quote is invoker/service-only and calls the private shared operation.
-- Grant that internal execute to the trusted service_role/postgres roles only.
revoke all on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) from public;
revoke all on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) from anon;
revoke all on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) from authenticated;
grant execute on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) to service_role;
grant execute on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) to postgres;

-- accept_quote is invoker/service-only; the caller also needs schema USAGE to
-- resolve the private shared operation inside the definer body.
grant usage on schema private to service_role;
grant usage on schema private to postgres;