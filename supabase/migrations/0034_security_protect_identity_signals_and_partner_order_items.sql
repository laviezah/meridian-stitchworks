-- 0034: Least-privilege protection for customer_identity_signals and partner_order_items
-- Forward-only security correction (no historical migration edits).
--
-- Problem (prior audit): both tables had RLS disabled and full table grants to
-- anon/authenticated, exposing identity-verification PII and internal partner
-- order linkage to any authenticated/anonymous client via direct PostgREST queries.
--
-- Fix:
--   * Enable RLS on both tables.
--   * Revoke ALL direct privileges from anon and authenticated (anon: zero access;
--     authenticated: retains SELECT only, constrained by an Admin-only policy).
--   * Add a single read-only Admin review policy per table (is_admin()).
--   * Writes remain restricted to trusted server-side SECURITY DEFINER operations
--     (postgres owner and service_role are table owners / BYPASSRLS) that validate
--     the acting user inside the function (create_customer_account[_at_signup],
--     partner_order_items_match_order, partner_order_sent_guard).
--
-- No client/server code reads these tables directly (verified: grep in src/ returns
-- nothing); the only access paths are the authorized definer functions/triggers.
-- customer_identity_group_members (group_id, account_id only) already has RLS and
-- contains no sensitive signal fields, so it does not leak the protected data.

ALTER TABLE public.customer_identity_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_order_items ENABLE ROW LEVEL SECURITY;

-- Drop direct table privileges for non-privileged roles. postgres/service_role keep
-- their privileges (owner / BYPASSRLS) for authorized server-side operations.
REVOKE ALL ON public.customer_identity_signals FROM anon, authenticated;
REVOKE ALL ON public.partner_order_items FROM anon, authenticated;

-- authenticated keeps SELECT only (needed for the Admin review policy below); RLS
-- restricts it to Admin rows, so ordinary customers/Managers/Support/production see 0.
GRANT SELECT ON public.customer_identity_signals TO authenticated;
GRANT SELECT ON public.partner_order_items TO authenticated;

-- Admin review (read-only). No INSERT/UPDATE/DELETE policies for authenticated:
-- direct writes are denied; writes go only via authorized server-side definer ops.
CREATE POLICY customer_identity_signals_admin_select
  ON public.customer_identity_signals
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY partner_order_items_admin_select
  ON public.partner_order_items
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
