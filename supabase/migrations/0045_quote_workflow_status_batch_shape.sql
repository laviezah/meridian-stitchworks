-- 0045_quote_workflow_status_batch_shape.sql
-- The batch wrapper returned the workflow objects directly; the queue API maps
-- { request_id, workflow } pairs. Wrap each element explicitly so the contract
-- is unambiguous for the API and any future consumer.

create or replace function public.quote_workflow_status_batch(p_ids uuid[])
returns jsonb
language sql
stable
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('request_id', s.request_id, 'workflow', s.workflow)
      order by s.request_id
    ),
    '[]'::jsonb
  )
  from (
    select r.id as request_id, public.quote_workflow_status(r.id) as workflow
      from public.quote_requests r
     where r.id = any(p_ids)
  ) s;
$$;

revoke all on function public.quote_workflow_status_batch(uuid[]) from public, anon, authenticated;
grant execute on function public.quote_workflow_status_batch(uuid[]) to service_role;