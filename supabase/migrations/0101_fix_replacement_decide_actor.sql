-- 0101_fix_replacement_decide_actor.sql
-- Harden decide_replacement_request: derive the acting staff profile from
-- auth.uid() instead of trusting a caller-supplied actor, so a customer cannot
-- approve their own request (or spoof a staff actor). Drops the 3-arg version
-- from 0100 and recreates the 2-arg version. Reuses create_replacement_order
-- for the actual zero-charge creation.
BEGIN;

DROP FUNCTION IF EXISTS public.decide_replacement_request(uuid, text, uuid);

CREATE OR REPLACE FUNCTION public.decide_replacement_request(
  p_request_id uuid,
  p_decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.replacement_requests;
  v_is_admin boolean;
  v_is_manager boolean;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.replacement_requests r WHERE r.id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement request not found.' USING ERRCODE = 'P0002';
  END IF;

  -- Authorization: Admin OR active Manager for the request's account.
  SELECT EXISTS (
    SELECT 1 FROM public.user_role_assignments ura
    JOIN public.system_roles sr ON sr.id = ura.role_id
    WHERE ura.profile_id = v_actor AND sr.key = 'admin' AND ura.revoked_at IS NULL
  ) INTO v_is_admin;
  SELECT EXISTS (
    SELECT 1 FROM public.manager_client_assignments mca
    WHERE mca.manager_profile_id = v_actor AND mca.account_id = v_req.account_id AND mca.status = 'active'
  ) INTO v_is_manager;
  IF NOT (v_is_admin OR v_is_manager) THEN
    RAISE EXCEPTION 'Unauthorized.' USING ERRCODE = '42501';
  END IF;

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
    v_result := public.create_replacement_order(v_req.parent_order_id, v_req.reason, v_actor);
    UPDATE public.replacement_requests
       SET status = 'approved', reviewed_by_profile_id = v_actor,
           decided_at = now(), replacement_order_id = (v_result->>'replacement_order_id')::uuid,
           updated_at = now()
     WHERE id = p_request_id;
    INSERT INTO public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor, 'replacement.approved', 'replacement_request', p_request_id,
            jsonb_build_object('parent_order_id', v_req.parent_order_id,
              'replacement_order_id', v_result->>'replacement_order_id'));
    RETURN jsonb_build_object('status', 'approved', 'replacement_order_id', v_result->>'replacement_order_id', 'idempotent', false);
  ELSIF p_decision = 'rejected' THEN
    UPDATE public.replacement_requests
       SET status = 'rejected', reviewed_by_profile_id = v_actor,
           decided_at = now(), updated_at = now()
     WHERE id = p_request_id;
    INSERT INTO public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor, 'replacement.rejected', 'replacement_request', p_request_id,
            jsonb_build_object('parent_order_id', v_req.parent_order_id));
    RETURN jsonb_build_object('status', 'rejected', 'idempotent', false);
  ELSE
    RAISE EXCEPTION 'Invalid decision.' USING ERRCODE = '22023';
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.decide_replacement_request(uuid, text) TO authenticated;

COMMIT;