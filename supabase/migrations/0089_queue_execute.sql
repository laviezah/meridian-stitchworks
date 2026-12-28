-- Meridian Stitchworks — Phase 2.3: the queue view is admin-only data.
-- The API already checks the Admin role; this also prevents direct
-- authenticated access while keeping the server-side (service_role) path.

revoke execute on function public.admin_business_verification_queue() from authenticated;
revoke execute on function public.admin_business_verification_queue() from anon;
grant execute on function public.admin_business_verification_queue() to service_role;
