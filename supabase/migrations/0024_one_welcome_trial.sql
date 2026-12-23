-- ============================================================
-- Meridian Stitchworks — One Welcome Free Trial (Part 4)
-- Forward-only. Enforces at the database level:
--   * ONE welcome free trial per verified (confirmed) business identity.
--   * Digitizing only, one eligible design, no Vector Artwork / Patch trials.
--   * NO second and NO discretionary trial. The discretionary-grant path is
--     removed: new discretionary grants are blocked by trigger, the manager
--     discretionary INSERT policy is dropped, and save_quote_draft rejects a
--     free line once the welcome is used (it does not grant a discretionary one).
--   * Provisional identities cannot claim trials (welcome requires a confirmed group).
--   * Multiple employees share the business entitlement (grant is per identity group).
--   * Concurrent redemption is safe (advisory lock + unique-index on conflict).
-- Historical discretionary rows are PRESERVED (the trigger is BEFORE INSERT only).
-- The free trial still flows through the normal quote -> accept -> Order workflow.
-- ============================================================

-- 1. Block NEW discretionary grants at the DB level (historical rows untouched).
create or replace function public.trial_grants_block_discretionary()
returns trigger language plpgsql as $$
begin
  if new.grant_type = 'discretionary' then
    raise exception 'discretionary trial grants are no longer permitted' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists trial_grants_block_discretionary_trg on public.trial_grants;
create trigger trial_grants_block_discretionary_trg
  before insert on public.trial_grants
  for each row execute function public.trial_grants_block_discretionary();

-- 2. Drop the manager discretionary INSERT policy (the discretionary-grant path).
drop policy if exists trial_grants_insert_manager_admin on public.trial_grants;

-- 3. Let a draft item be deleted without blocking the (consumed) welcome grant:
--    the grant persists as the one-time entitlement; its item reference is nulled.
alter table public.trial_grants drop constraint if exists trial_grants_quote_version_item_id_fkey;
alter table public.trial_grants
  add constraint trial_grants_quote_version_item_id_fkey
  foreign key (quote_version_item_id) references public.quote_version_items(id)
  on delete set null;

-- 4. Replace redeem_automatic_welcome: confirmed-only, concurrency-safe (advisory
--    lock + unique-index on conflict), idempotent create-or-return, service-only.
create or replace function public.redeem_automatic_welcome(
  p_account_id uuid,
  p_quote_version_item_id uuid
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_group uuid; v_grant uuid;
begin
  select gm.group_id into v_group
  from public.customer_identity_group_members gm
  join public.customer_identity_groups g on g.id = gm.group_id
  where gm.account_id = p_account_id and g.status = 'confirmed'
  order by g.created_at limit 1;
  if v_group is null then
    return null;  -- provisional / no confirmed business identity -> no welcome
  end if;

  -- Serialize redemption per business so concurrent claims yield one grant.
  perform pg_advisory_xact_lock(hashtext(v_group::text));

  select tg.id into v_grant
  from public.trial_grants tg
  where tg.identity_group_id = v_group and tg.grant_type = 'automatic_welcome'
  limit 1;
  if v_grant is not null then
    return v_grant;  -- already entitled (idempotent)
  end if;

  insert into public.trial_grants(identity_group_id, account_id, quote_version_item_id, grant_type)
  values (v_group, p_account_id, p_quote_version_item_id, 'automatic_welcome')
  on conflict (identity_group_id) where grant_type = 'automatic_welcome' and identity_group_id is not null
  do nothing
  returning id into v_grant;

  if v_grant is null then  -- concurrent insert won; return the existing grant
    select tg.id into v_grant
    from public.trial_grants tg
    where tg.identity_group_id = v_group and tg.grant_type = 'automatic_welcome'
    limit 1;
  end if;
  return v_grant;
end $$;
revoke all on function public.redeem_automatic_welcome(uuid, uuid) from public, anon, authenticated;
grant execute on function public.redeem_automatic_welcome(uuid, uuid) to service_role;

-- 5. Replace save_quote_draft: one free-trial line per business (carry-over reuse
--    when re-saving the same draft, reject otherwise); NO discretionary grants.
create or replace function public.save_quote_draft(
  p_request_id uuid,
  p_actor uuid,
  p_lines jsonb,
  p_header jsonb default '{}'::jsonb,
  p_discretionary_reason text default null
) returns jsonb
language plpgsql
as $$
declare
  v_req record;
  v_quote_id uuid;
  v_ver_id uuid;
  v_ver_num int;
  v_ver_status text;
  v_is_new boolean := false;
  v_el jsonb;
  v_idx int := 0;
  v_item_id uuid;
  v_mode text;
  v_cat text;
  v_qty numeric;
  v_price numeric;
  v_amount numeric;
  v_desc text;
  v_turn text;
  v_qri uuid;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_shipping numeric := 0;
  v_tax numeric := 0;
  v_shipping_mode text := 'chargeable';
  v_total numeric := 0;
  v_grant uuid;
  v_reason text := nullif(btrim(coalesce(p_discretionary_reason, '')), '');
  v_existing_welcome uuid;
  v_carry_over boolean := false;
  v_free_count int := 0;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Provide at least one line.' using errcode = '22023';
  end if;

  -- Lock the request so concurrent prepare/edit cannot interleave.
  select * into v_req from public.quote_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  -- Authorization: admin *** or the manager this request is assigned to.
  if not exists (
        select 1 from public.user_role_assignments ura
        join public.system_roles sr on sr.id = ura.role_id
        where ura.profile_id = p_actor and sr.key = 'admin' and ura.revoked_at is null
      )
     and p_actor is distinct from v_req.assigned_manager_profile_id then
    raise exception 'You can only prepare quotes for your assigned requests.' using errcode = '42501';
  end if;

  -- Only a pre-send request can be prepared/edited as a draft.
  if v_req.status not in ('submitted','under_review','awaiting_customer_information','ready_to_quote') then
    raise exception 'This request is in "%" and cannot be edited as a draft.', v_req.status
      using errcode = '22023';
  end if;

  -- Find or create the quote.
  select id into v_quote_id from public.quotes where quote_request_id = p_request_id;
  if v_quote_id is null then
    insert into public.quotes (quote_request_id, created_by)
      values (p_request_id, p_actor) returning id into v_quote_id;
  end if;

  -- Target version: an existing draft if present, else a new draft version.
  select qv.id, qv.version_number, qv.status
    into v_ver_id, v_ver_num, v_ver_status
    from public.quotes q
    join public.quote_versions qv on qv.id = q.current_version_id
   where q.id = v_quote_id;

  if v_ver_id is null or v_ver_status <> 'draft' then
    v_ver_num := coalesce(
      (select max(version_number) from public.quote_versions where quote_id = v_quote_id), 0) + 1;
    insert into public.quote_versions (quote_id, version_number, status, pricing_currency, created_by)
      values (v_quote_id, v_ver_num, 'draft', 'USD', p_actor)
      returning id into v_ver_id;
    v_is_new := true;
  end if;

  -- Welcome entitlement: at most ONE free_trial line, and only if the business
  -- has not already spent its welcome on a different draft (no second/discretionary).
  v_free_count := (select count(*) from jsonb_array_elements(p_lines) e where e->>'pricing_mode' = 'free_trial');
  select tg.id into v_existing_welcome
    from public.trial_grants tg
    where tg.account_id = v_req.account_id and tg.grant_type = 'automatic_welcome'
    limit 1;
  if v_existing_welcome is not null then
    v_carry_over := exists (
      select 1 from public.quote_version_items qi
      where qi.quote_version_id = v_ver_id
        and qi.id = (select tg.quote_version_item_id from public.trial_grants tg where tg.id = v_existing_welcome)
    );
  end if;
  if v_free_count > 1 then
    raise exception 'Only one free-trial (welcome) design is allowed per business.' using errcode = '22023';
  end if;
  if v_free_count = 1 and v_existing_welcome is not null and not v_carry_over then
    raise exception 'The welcome free trial has already been used for this business.' using errcode = '22023';
  end if;

  -- Drop discretionary grants tied to the lines being replaced (draft only).
  -- Automatic-welcome grants are NEVER deleted: they are the consumed entitlement.
  delete from public.trial_grants
   where grant_type = 'discretionary'
     and quote_version_item_id in (select id from public.quote_version_items where quote_version_id = v_ver_id);

  -- Replace the draft's line items.
  delete from public.quote_version_items where quote_version_id = v_ver_id;

  for v_el in select * from jsonb_array_elements(p_lines) with ordinality as t(e, ord)
  loop
    v_idx := v_idx + 1;
    v_desc := left(coalesce(v_el->>'description', ''), 500);
    if v_desc = '' then
      raise exception 'Line % needs a description.', v_idx using errcode = '22023';
    end if;
    v_qty := coalesce((v_el->>'quantity')::numeric, 1);
    v_price := coalesce((v_el->>'unit_price')::numeric, 0);
    v_mode := coalesce(v_el->>'pricing_mode', 'priced');
    v_cat := coalesce(v_el->>'service_category', 'digitizing');
    v_turn := coalesce(v_el->>'turnaround', p_header->>'turnaround_text');
    v_qri := nullif(v_el->>'quote_request_item_id', '')::uuid;

    if v_mode not in ('priced','free_trial') then
      raise exception 'Line %: invalid pricing mode.', v_idx using errcode = '22023';
    end if;
    if v_cat not in ('digitizing','vector_art','patches') then
      raise exception 'Line %: invalid service category.', v_idx using errcode = '22023';
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Line %: quantity must be greater than zero.', v_idx using errcode = '22023';
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'Line %: unit price cannot be negative.', v_idx using errcode = '22023';
    end if;

    if v_mode = 'free_trial' then
      if v_cat <> 'digitizing' then
        raise exception 'Line %: free trial is only available for Digitizing.', v_idx using errcode = '22023';
      end if;
      v_price := 0;
      v_amount := 0;
    else
      v_amount := v_qty * v_price;
      if v_amount <= 0 then
        raise exception 'Line %: a priced line must be greater than $0.00.', v_idx using errcode = '22023';
      end if;
    end if;

    insert into public.quote_version_items
      (quote_version_id, line_number, quote_request_item_id, description,
       quantity, unit_price, amount, pricing_mode, service_category, turnaround)
    values (v_ver_id, v_idx, v_qri, v_desc, v_qty, v_price, v_amount, v_mode, v_cat, v_turn)
    returning id into v_item_id;

    if v_mode = 'free_trial' then
      if v_carry_over and v_existing_welcome is not null then
        -- Carry-over: re-saving the draft that holds the welcome design; re-point it.
        update public.trial_grants set quote_version_item_id = v_item_id where id = v_existing_welcome;
      else
        -- Fresh: redeem the one-time welcome for this confirmed business.
        v_grant := public.redeem_automatic_welcome(v_req.account_id, v_item_id);
        if v_grant is null then
          raise exception 'No welcome free trial is available (a confirmed business identity is required).'
            using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;

  -- Header and totals.
  v_discount := coalesce((p_header->>'discount')::numeric, 0);
  v_shipping_mode := coalesce(p_header->>'shipping_mode', 'chargeable');
  if v_shipping_mode not in ('chargeable','on_us') then
    raise exception 'Invalid shipping mode.' using errcode = '22023';
  end if;
  v_shipping := case when v_shipping_mode = 'on_us' then 0
                    else coalesce((p_header->>'shipping')::numeric, 0) end;
  v_tax := coalesce((p_header->>'tax')::numeric, 0);
  if v_discount < 0 or v_shipping < 0 or v_tax < 0 then
    raise exception 'Discount, shipping and tax cannot be negative.' using errcode = '22023';
  end if;

  select coalesce(sum(amount), 0) into v_subtotal
    from public.quote_version_items where quote_version_id = v_ver_id;
  v_total := v_subtotal - v_discount + v_shipping + v_tax;
  if v_total < 0 then
    raise exception 'Total cannot be negative.' using errcode = '22023';
  end if;

  update public.quote_versions
     set subtotal = v_subtotal, discount = v_discount, shipping = v_shipping,
         tax = v_tax, total = v_total, shipping_mode = v_shipping_mode,
         turnaround_text = nullif(p_header->>'turnaround_text', ''),
         terms = nullif(p_header->>'terms', ''),
         expires_at = nullif(p_header->>'expires_at', '')::timestamptz,
         updated_at = now()
   where id = v_ver_id;

  update public.quotes set current_version_id = v_ver_id where id = v_quote_id;
  update public.quote_requests
     set status = 'ready_to_quote', updated_at = now() where id = p_request_id;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (p_actor,
          case when v_is_new then 'quote.prepared' else 'quote.draft_updated' end,
          'quote_request', p_request_id,
          jsonb_build_object('quote_id', v_quote_id, 'version_id', v_ver_id,
            'version_number', v_ver_num, 'total', v_total,
            'line_count', jsonb_array_length(p_lines), 'created', v_is_new));

  return jsonb_build_object(
    'quote_id', v_quote_id, 'version_id', v_ver_id, 'version_number', v_ver_num,
    'subtotal', v_subtotal, 'discount', v_discount, 'shipping', v_shipping,
    'tax', v_tax, 'total', v_total, 'is_new', v_is_new);
end $$;

revoke all on function public.save_quote_draft(uuid, uuid, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.save_quote_draft(uuid, uuid, jsonb, jsonb, text)
  to service_role;
