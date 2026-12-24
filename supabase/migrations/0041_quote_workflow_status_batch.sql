-- 0041_quote_workflow_status_batch.sql
-- Batch workflow status for the manager queue.
-- quote_workflow_status(uuid) is one RPC per request; the queue loads up to 100,
-- which would be 100 round trips. This batch version calls the canonical
-- per-request function once per id inside SQL and returns the same shape, so the
-- API and any future consumer get identical data in one round trip.
-- service_role only (same trust boundary as the single-request function).

create or replace function public.quote_workflow_status_batch(p_ids uuid[])
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(s.workflow order by s.request_id), '[]'::jsonb)
  from (
    select r.id as request_id, public.quote_workflow_status(r.id) as workflow
      from public.quote_requests r
     where r.id = any(p_ids)
  ) s;
$$;

revoke all on function public.quote_workflow_status_batch(uuid[]) from public, anon, authenticated;
grant execute on function public.quote_workflow_status_batch(uuid[]) to service_role;