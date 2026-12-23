-- 0030_order_replacement_lineage.sql
-- Immutable replacement lineage for Orders (Q5 full replacement).
-- Adds 'replacement' pricing_mode, order_relationships table, and canonical no-charge replacement authorization.

BEGIN;

-- 1) Extend pricing_mode check constraints to include 'replacement'
-- quote_version_items
ALTER TABLE public.quote_version_items
  DROP CONSTRAINT quote_version_items_pricing_mode_check;
ALTER TABLE public.quote_version_items
  ADD CONSTRAINT quote_version_items_pricing_mode_check
  CHECK (pricing_mode = ANY (ARRAY['priced'::text, 'free_trial'::text, 'replacement'::text]));

-- order_items
ALTER TABLE public.order_items
  DROP CONSTRAINT order_items_pricing_mode_check;
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_pricing_mode_check
  CHECK (pricing_mode = ANY (ARRAY['priced'::text, 'free_trial'::text, 'replacement'::text]));

-- For 'replacement' pricing_mode, amount and unit_price must be zero (no charge).
-- Add constraints on both tables.
ALTER TABLE public.quote_version_items
  ADD CONSTRAINT quote_replacement_zero_amount
  CHECK (pricing_mode <> 'replacement' OR (amount = 0 AND unit_price = 0));
ALTER TABLE public.order_items
  ADD CONSTRAINT order_replacement_zero_amount
  CHECK (pricing_mode <> 'replacement' OR (amount = 0 AND unit_price = 0));

-- 2) order_relationships table: immutable link from replacement Order to original Order
CREATE TABLE public.order_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  replacement_order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  original_order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  replacement_type text NOT NULL CHECK (replacement_type IN ('full_replacement')),
  reason text NOT NULL,
  authorized_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamp WITH TIME ZONE NOT NULL DEFAULT now(),
  -- One replacement relationship per replacement order (each replacement has exactly one original)
  CONSTRAINT order_relationships_replacement_unique UNIQUE (replacement_order_id),
  -- A replacement must be for the same customer account (enforced by trigger)
  CONSTRAINT order_relationships_self_ref CHECK (replacement_order_id <> original_order_id)
);

-- RLS
ALTER TABLE public.order_relationships ENABLE ROW LEVEL SECURITY;

-- Admins see all
CREATE POLICY order_relationships_admin_all
  ON public.order_relationships
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Managers see relationships where they manage the account (via either order's account)
CREATE POLICY order_relationships_manager_select
  ON public.order_relationships
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      JOIN public.manager_client_assignments mca
        ON mca.account_id = o.account_id
       AND mca.manager_profile_id = auth.uid()
       AND mca.status = 'active'
       AND mca.ended_at IS NULL
      WHERE o.id = order_relationships.replacement_order_id
         OR o.id = order_relationships.original_order_id
    )
  );

-- Customers see relationships for their own account's orders
CREATE POLICY order_relationships_customer_select
  ON public.order_relationships
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      JOIN public.customer_account_memberships cam
        ON cam.account_id = o.account_id
       AND cam.profile_id = auth.uid()
      WHERE o.id = order_relationships.replacement_order_id
         OR o.id = order_relationships.original_order_id
    )
  );

-- No INSERT/UPDATE/DELETE for non-admins (relationships are immutable, created only by SECURITY DEFINER function)

-- 3) Trigger to enforce same-account rule on order_relationships
CREATE OR REPLACE FUNCTION public.order_relationships_same_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
DECLARE
  v_repl_account uuid;
  v_orig_account uuid;
BEGIN
  SELECT account_id INTO v_repl_account FROM public.orders WHERE id = NEW.replacement_order_id;
  SELECT account_id INTO v_orig_account FROM public.orders WHERE id = NEW.original_order_id;
  IF v_repl_account IS DISTINCT FROM v_orig_account THEN
    RAISE EXCEPTION 'Replacement order must belong to the same customer account as the original order.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS order_relationships_same_account_trg ON public.order_relationships;
CREATE TRIGGER order_relationships_same_account_trg
BEFORE INSERT ON public.order_relationships
FOR EACH ROW EXECUTE FUNCTION public.order_relationships_same_account();

-- 4) Canonical no-charge replacement authorization: create_replacement_order
-- Creates a new no-charge quote version on the original quote, accepts it internally,
-- creates the replacement order + items, and links via order_relationships.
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
  SELECT public.is_admin() INTO v_actor_is_admin;
  SELECT public.account_manageable(v_account_id) INTO v_actor_is_manager
    FROM public.manager_client_assignments mca
   WHERE mca.account_id = v_account_id
     AND mca.manager_profile_id = p_actor
     AND mca.status = 'active'
     AND mca.ended_at IS NULL
   LIMIT 1;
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

-- Grant execute to authenticated (RLS/authorization inside function)
GRANT EXECUTE ON FUNCTION public.create_replacement_order(uuid, text, uuid) TO authenticated;

COMMIT;