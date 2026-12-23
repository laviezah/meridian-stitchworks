-- 0033_fix_replacement_authorization.sql
-- Fix create_replacement_order authorization: check actor's admin role and manager assignment directly
-- (SECURITY DEFINER function cannot use auth.uid() for the passed actor).

BEGIN;

CREATE OR REPLACE FUNCTION public.create_replacement_order(
  p_original_order_id uuid,
  p_reason text,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
DECLARE
  v_orig_order RECORD;
  v_quote_id uuid;
  v_orig_version_id uuid;
  v_account_id uuid;
  v_new_version_id uuid;
  v_new_version_num integer;
  v_new_order_id uuid;
  v_actor_is_admin boolean;
  v_actor_is_manager boolean;
BEGIN
  -- Lock the original order row for the duration
  SELECT o.*, q.quote_request_id INTO v_orig_order
    FROM public.orders o
    JOIN public.quotes q ON q.id = o.quote_id
   WHERE o.id = p_original_order_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original order not found.' USING ERRCODE = 'P0002';
  END IF;

  v_quote_id := v_orig_order.quote_id;
  v_orig_version_id := v_orig_order.quote_version_id;
  v_account_id := v_orig_order.account_id;

  -- Authorization: actor must be Admin OR active Manager assigned to this account
  -- Check admin role directly (SECURITY DEFINER cannot use auth.uid() for passed actor)
  SELECT EXISTS (
    SELECT 1 FROM public.user_role_assignments ura
    JOIN public.system_roles sr ON sr.id = ura.role_id
   WHERE ura.profile_id = p_actor
     AND sr.key = 'admin'
     AND ura.revoked_at IS NULL
  ) INTO v_actor_is_admin;

  -- Check active manager assignment for this account
  SELECT EXISTS (
    SELECT 1 FROM public.manager_client_assignments mca
   WHERE mca.account_id = v_account_id
     AND mca.manager_profile_id = p_actor
     AND mca.status = 'active'
     AND mca.ended_at IS NULL
  ) INTO v_actor_is_manager;

  IF NOT (v_actor_is_admin OR v_actor_is_manager) THEN
    RAISE EXCEPTION 'Only an Admin or the assigned Manager may authorize a replacement order.'
      USING ERRCODE = '42501';
  END IF;

  -- Determine next version number on this quote
  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_new_version_num
    FROM public.quote_versions WHERE quote_id = v_quote_id;

  -- Create the no-charge replacement quote version as DRAFT first (so items can be added)
  INSERT INTO public.quote_versions (
    quote_id,
    version_number,
    status,
    pricing_currency,
    subtotal,
    discount,
    shipping,
    tax,
    total,
    shipping_mode,
    created_by,
    expires_at,
    terms
  )
  SELECT v_quote_id,
         v_new_version_num,
         'draft',
         'USD',
         0, 0, 0, 0, 0,
         'on_us',
         p_actor,
         NULL,
         qv.terms
    FROM public.quote_versions qv
   WHERE qv.id = v_orig_version_id
  RETURNING id INTO v_new_version_id;

  -- Copy quote_version_items as 'replacement' (zero amount/unit_price)
  INSERT INTO public.quote_version_items (
    quote_version_id,
    line_number,
    quote_request_item_id,
    description,
    quantity,
    unit_price,
    amount,
    pricing_mode,
    service_category,
    turnaround
  )
  SELECT v_new_version_id,
         i.line_number,
         i.quote_request_item_id,
         i.description,
         i.quantity,
         0,
         0,
         'replacement',
         i.service_category,
         i.turnaround
    FROM public.quote_version_items i
   WHERE i.quote_version_id = v_orig_version_id;

  -- Transition replacement version to 'sent' (allowed from draft)
  UPDATE public.quote_versions
     SET status = 'sent'
   WHERE id = v_new_version_id;

  -- Accept the replacement quote version internally (bypass customer actor check)
  -- This mirrors accept_quote but for an internal no-charge replacement
  INSERT INTO public.orders (quote_id, quote_version_id, account_id, total, status)
  VALUES (v_quote_id, v_new_version_id, v_account_id, 0, 'confirmed')
  RETURNING id INTO v_new_order_id;

  INSERT INTO public.order_items (
    order_id,
    quote_version_item_id,
    description,
    quantity,
    unit_price,
    amount,
    pricing_mode,
    service_category,
    turnaround
  )
  SELECT v_new_order_id,
         i.id,
         i.description,
         i.quantity,
         i.unit_price,
         i.amount,
         i.pricing_mode,
         i.service_category,
         i.turnaround
    FROM public.quote_version_items i
   WHERE i.quote_version_id = v_new_version_id;

  -- Mark the replacement quote version as accepted
  UPDATE public.quote_versions
     SET status = 'accepted', accepted_at = now()
   WHERE id = v_new_version_id;

  -- Link replacement to original (immutable)
  INSERT INTO public.order_relationships (
    replacement_order_id,
    original_order_id,
    replacement_type,
    reason,
    authorized_by
  )
  VALUES (
    v_new_order_id,
    p_original_order_id,
    'full_replacement',
    p_reason,
    p_actor
  );

  -- Activity audit
  INSERT INTO public.activity_events (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_actor,
    'order.replacement_created',
    'order',
    v_new_order_id,
    jsonb_build_object(
      'original_order_id', p_original_order_id,
      'quote_id', v_quote_id,
      'quote_version_id', v_new_version_id,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object(
    'replacement_order_id', v_new_order_id,
    'quote_version_id', v_new_version_id,
    'status', 'created'
  );
END;
$function$;

COMMIT;