-- Meridian Stitchworks — Phase 2.3: table-level SELECT would re-expose notes.
-- Replace it with explicit column grants so internal notes/evidence stay
-- server-side while customers/staff can still read non-sensitive fields.

revoke select on public.customer_business_verifications from authenticated;
grant select (account_id, status, decided_by, decided_at, reason, created_at, updated_at)
  on public.customer_business_verifications to authenticated;

revoke select on public.customer_business_verification_events from authenticated;
grant select (id, account_id, from_status, to_status, reason, source, actor_profile_id, created_at)
  on public.customer_business_verification_events to authenticated;
