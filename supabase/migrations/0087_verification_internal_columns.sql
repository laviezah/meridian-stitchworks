-- Meridian Stitchworks — Phase 2.3: keep internal notes/evidence out of
-- customer-readable columns. RLS still limits rows to the account's members;
-- column privileges remove the note fields from authenticated access.
-- Admin/server access uses the owner/service role and remains unaffected.

revoke select (notes) on public.customer_business_verifications from authenticated;
revoke select (notes) on public.customer_business_verification_events from authenticated;

-- Keep the non-sensitive columns available to the account's members and admin.
grant select (account_id, status, decided_by, decided_at, reason, created_at, updated_at)
  on public.customer_business_verifications to authenticated;
grant select (account_id, from_status, to_status, reason, source, actor_profile_id, created_at)
  on public.customer_business_verification_events to authenticated;
