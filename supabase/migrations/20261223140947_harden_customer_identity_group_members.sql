-- Restrict customer identity-group membership mappings to Admin read-only access.
-- The join table links customer accounts that are grouped under a verified/provisional
-- business identity. Customers and operational staff must not inspect or alter it.
-- Signup/trial/replacement domain functions retain their owner/service-role write path.

ALTER TABLE public.customer_identity_group_members ENABLE ROW LEVEL SECURITY;

-- Policy permissiveness is additive in PostgreSQL. Remove every existing policy first
-- so a stale or manually-created authenticated ALL policy cannot continue to grant access.
DO $$
DECLARE
  v_policy record;
BEGIN
  FOR v_policy IN
    SELECT policyname
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_identity_group_members'
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.customer_identity_group_members',
      v_policy.policyname
    );
  END LOOP;
END;
$$;

-- Remove table-level and column-level direct privileges, including inherited PUBLIC access.
-- Authenticated Admins retain SELECT only; no browser/session role may directly mutate links.
REVOKE ALL PRIVILEGES ON TABLE public.customer_identity_group_members
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES (group_id, account_id)
  ON TABLE public.customer_identity_group_members
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.customer_identity_group_members TO authenticated;

-- Admins can inspect the mapping for identity review. All other authenticated users see
-- zero rows. Writes remain in trusted SECURITY DEFINER / service_role domain operations.
CREATE POLICY customer_identity_group_members_admin_select
  ON public.customer_identity_group_members
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
