-- 0100_replacement_requests.sql
-- Customer replacement REQUEST -> staff review/authorization -> restricted
-- zero-charge creation. The customer can only create a pending request with a
-- reason and a valid parent order. Only an Admin or an active Manager assigned
-- to the account can approve/reject; approval reuses create_replacement_order
-- (the existing restricted zero-charge RPC) so lineage/audit/zero-amount rules
-- are not reimplemented. A customer can never approve their own request.
BEGIN;

CREATE TABLE IF NOT EXISTS public.replacement_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  parent_order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (length(btrim(reason)) >= 5),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by_profile_id uuid NOT NULL REFERENCES public.profiles(id),
  reviewed_by_profile_id uuid REFERENCES public.profiles(id),
  decided_at timestamptz,
  replacement_order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT replacement_requests_idempotent UNIQUE (requested_by_profile_id, idempotency_key)
);

-- At most one pending request per (account, parent order).
CREATE UNIQUE INDEX IF NOT EXISTS replacement_requests_one_pending_per_parent
  ON public.replacement_requests (account_id, parent_order_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS replacement_requests_account_status_idx
  ON public.replacement_requests (account_id, status);

ALTER TABLE public.replacement_requests ENABLE ROW LEVEL SECURITY;

-- Customers can read requests for their own accounts; staff (Admin or active
-- Manager for the account) can read all requests for assigned accounts. Writes
-- are only via SECURITY DEFINER RPCs below (no direct insert/update policies).
DROP POLICY IF EXISTS replacement_requests_select_customer ON public.replacement_requests;
CREATE POLICY replacement_requests_select_customer ON public.replacement_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customer_account_memberships m
      WHERE m.profile_id = auth.uid() AND m.account_id = replacement_requests.account_id
    )
  );

DROP POLICY IF EXISTS replacement_requests_select_staff ON public.replacement_requests;
CREATE POLICY replacement_requests_select_staff ON public.replacement_requests
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.manager_client_assignments mca
      WHERE mca.manager_profile_id = auth.uid()
        AND mca.account_id = replacement_requests.account_id
        AND mca.status = 'active'
    )
  );

-- Customer requests a replacement. Creates a PENDING request only (no order).
CREATE OR REPLACE FUNCTION public.request_replacement(
  p_parent_order_id uuid,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_account uuid;
  v_existing public.replacement_requests;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'Idempotency key is required.' USING ERRCODE = '22023';
  END IF;

  -- Resolve the parent order's account and verify the caller is a member.
  SELECT o.account_id INTO v_account
    FROM public.orders o WHERE o.id = p_parent_order_id;
  IF v_account IS NULL THEN
    RAISE EXCEPTION 'Original order not found.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.customer_account_memberships m
    WHERE m.profile_id = v_uid AND m.account_id = v_account
  ) THEN
    RAISE EXCEPTION 'You can only request replacements for your own orders.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id = p_parent_order_id) THEN
    RAISE EXCEPTION 'Original order has no items.' USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) < 5 THEN
    RAISE EXCEPTION 'A reason is required.' USING ERRCODE = '22023';
  END IF;

  -- Idempotent replay for the same key.
  SELECT * INTO v_existing FROM public.replacement_requests r
   WHERE r.requested_by_profile_id = v_uid AND r.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('request_id', v_existing.id, 'status', v_existing.status, 'idempotent', true);
  END IF;

  -- Duplicate pending for the same parent/account.
  IF EXISTS (
    SELECT 1 FROM public.replacement_requests r
    WHERE r.account_id = v_account AND r.parent_order_id = p_parent_order_id AND r.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A pending replacement request already exists for this order.' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.replacement_requests (
    account_id, parent_order_id, reason, status, requested_by_profile_id, idempotency_key
  ) VALUES (
    v_account, p_parent_order_id, btrim(p_reason), 'pending', v_uid, btrim(p_idempotency_key)
  ) RETURNING * INTO v_existing;

  INSERT INTO public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'replacement.requested', 'replacement_request', v_existing.id,
          jsonb_build_object('parent_order_id', p_parent_order_id, 'reason', btrim(p_reason)));

  RETURN jsonb_build_object('request_id', v_existing.id, 'status', v_existing.status, 'idempotent', false);
END;
$function$;

-- Staff review/authorization: approve (creates the zero-charge replacement via
-- the existing restricted RPC) or reject. Customers cannot call this (staff-only
-- authorization), so a customer can never approve their own request.
CREATE OR REPLACE FUNCTION public.decide_replacement_request(
  p_request_id uuid,
  p_decision text,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
DECLARE
  v_req public.replacement_requests;
  v_is_admin boolean;
  v_is_manager boolean;
  v_result jsonb;
BEGIN
  SELECT * INTO v_req FROM public.replacement_requests r WHERE r.id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement request not found.' USING ERRCODE = 'P0002';
  END IF;

  -- Authorization: Admin OR active Manager for the request's account.
  SELECT EXISTS (
    SELECT 1 FROM public.user_role_assignments ura
    JOIN public.system_roles sr ON sr.id = ura.role_id
    WHERE ura.profile_id = p_actor AND sr.key = 'admin' AND ura.revoked_at IS NULL
  ) INTO v_is_admin;
  SELECT EXISTS (
    SELECT 1 FROM public.manager_client_assignments mca
    WHERE mca.manager_profile_id = p_actor AND mca.account_id = v_req.account_id AND mca.status = 'active'
  ) INTO v_is_manager;
  IF NOT (v_is_admin OR v_is_manager) THEN
    RAISE EXCEPTION 'Unauthorized.' USING ERRCODE = '42501';
  END IF;

  -- Idempotent re-approval returns the existing replacement (no second order).
  IF v_req.status = 'approved' THEN
    RETURN jsonb_build_object('status', 'approved', 'replacement_order_id', v_req.replacement_order_id, 'idempotent', true);
  END IF;
  IF v_req.status = 'rejected' THEN
    RAISE EXCEPTION 'Request already rejected.' USING ERRCODE = '23505';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Request is not pending.' USING ERRCODE = '23505';
  END IF;

  IF p_decision = 'approved' THEN
    v_result := public.create_replacement_order(v_req.parent_order_id, v_req.reason, p_actor);
    UPDATE public.replacement_requests
       SET status = 'approved', reviewed_by_profile_id = p_actor,
           decided_at = now(), replacement_order_id = (v_result->>'replacement_order_id')::uuid,
           updated_at = now()
     WHERE id = p_request_id;
    INSERT INTO public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    VALUES (p_actor, 'replacement.approved', 'replacement_request', p_request_id,
            jsonb_build_object('parent_order_id', v_req.parent_order_id,
              'replacement_order_id', v_result->>'replacement_order_id'));
    RETURN jsonb_build_object('status', 'approved', 'replacement_order_id', v_result->>'replacement_order_id', 'idempotent', false);
  ELSIF p_decision = 'rejected' THEN
    UPDATE public.replacement_requests
       SET status = 'rejected', reviewed_by_profile_id = p_actor,
           decided_at = now(), updated_at = now()
     WHERE id = p_request_id;
    INSERT INTO public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    VALUES (p_actor, 'replacement.rejected', 'replacement_request', p_request_id,
            jsonb_build_object('parent_order_id', v_req.parent_order_id));
    RETURN jsonb_build_object('status', 'rejected', 'idempotent', false);
  ELSE
    RAISE EXCEPTION 'Invalid decision.' USING ERRCODE = '22023';
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.request_replacement(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_replacement_request(uuid, text, uuid) TO authenticated;

COMMIT;