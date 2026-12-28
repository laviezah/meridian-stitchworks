-- 0094_fix_order_item_quote_check.sql
-- Fixes the order_items_origin_guard: quote_version_items has no quote_id column.
-- Resolve the owning quote through quote_versions instead.
--
-- Forward-only, test/dev only.

CREATE OR REPLACE FUNCTION public.order_items_origin_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order public.orders;
  v_quote_item public.quote_version_items;
  v_arrangement public.customer_price_arrangements;
  v_artwork uuid;
begin
  select * into v_order from public.orders o where o.id = new.order_id for update;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if new.quote_version_item_id is not null then
    if v_order.origin <> 'quote' then
      raise exception 'Direct/Repeat order items cannot reference a quote-version item.' using errcode = '23514';
    end if;
    select * into v_quote_item from public.quote_version_items i where i.id = new.quote_version_item_id;
    if not found then
      raise exception 'Quote version item not found.' using errcode = 'P0002';
    end if;
    if (select qv.quote_id from public.quote_versions qv where qv.id = v_quote_item.quote_version_id) is distinct from v_order.quote_id then
      raise exception 'Quote version item does not belong to the order quote.' using errcode = '23514';
    end if;
    if new.pricing_basis_id is not null then
      raise exception 'Quote-origin order items must not carry a pricing basis.' using errcode = '23514';
    end if;
  else
    if v_order.origin = 'quote' then
      raise exception 'Quote-origin order items require a quote-version item.' using errcode = '23514';
    end if;
    if new.pricing_basis_id is null then
      raise exception 'Direct/Repeat order items require an approved pricing basis.' using errcode = '23514';
    end if;
    select * into v_arrangement
      from public.customer_price_arrangements a
     where a.id = new.pricing_basis_id;
    if not found then
      raise exception 'Pricing arrangement not found.' using errcode = 'P0002';
    end if;
    if v_arrangement.account_id is distinct from v_order.account_id then
      raise exception 'Pricing arrangement belongs to another account.' using errcode = '23514';
    end if;
    if not v_arrangement.is_active
       or v_arrangement.valid_from > now()
       or (v_arrangement.valid_to is not null and v_arrangement.valid_to <= now()) then
      raise exception 'Pricing arrangement is not active.' using errcode = '23514';
    end if;
    if new.unit_price is distinct from v_arrangement.unit_price then
      raise exception 'Order price does not match the approved pricing arrangement.' using errcode = '23514';
    end if;
    if new.pricing_mode not in ('priced','free_trial') then
      raise exception 'Unsupported pricing mode for a Direct/Repeat item.' using errcode = '23514';
    end if;
    if new.amount is distinct from round(new.quantity * new.unit_price, 2) then
      raise exception 'Direct/Repeat line amount must equal quantity x unit price.' using errcode = '23514';
    end if;
  end if;

  -- Artwork references must exist and belong to a member/uploader for this account.
  if cardinality(new.artwork_refs) > 0 then
    if exists (
      select 1
        from unnest(new.artwork_refs) as fid(id)
       where not exists (
         select 1 from public.stored_files f
          where f.id = fid.id
            and (
              f.uploaded_by in (
                select m.profile_id from public.customer_account_memberships m
                 where m.account_id = v_order.account_id
              )
              or public.is_admin()
              or exists (
                select 1 from public.manager_client_assignments mca
                 where mca.account_id = v_order.account_id
                   and mca.manager_profile_id = f.uploaded_by
                   and mca.status = 'active' and mca.ended_at is null
              )
            )
     )
    ) then
      raise exception 'One or more artwork references are not available for this account.' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;