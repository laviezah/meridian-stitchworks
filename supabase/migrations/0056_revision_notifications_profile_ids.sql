-- 0056_revision_notifications_profile_ids.sql
-- notify_profiles expects profiles.id values. The leader notification used the
-- job_assignments.staff_profile_id (a staff_profiles.id), which violates the
-- notifications recipient foreign key. Resolve the assignment to the staff
-- member's profile id.
create or replace function public.request_job_revision(
  p_order_item_id uuid,
  p_reason_code text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$

declare
  v_item public.order_items;
  v_order public.orders;
  v_quote public.quotes;
  v_original public.production_jobs;
  v_revision public.production_jobs;
  v_request public.job_revision_requests;
  v_notified uuid[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select oi.* into v_item from public.order_items oi where id = p_order_item_id;
  if not found then
    raise exception 'Order item not found.' using errcode = 'P0002';
  end if;

  select * into v_order from public.orders where id = v_item.order_id;
  select * into v_quote from public.quotes where id = v_order.quote_id;

  if not (
    public.is_admin()
    or public.is_manager_for_account(v_order.account_id)
    or exists (
      select 1 from public.customer_account_memberships m
      where m.account_id = v_order.account_id and m.profile_id = auth.uid()
    )
  ) then
    raise exception 'You are not permitted to request a revision for this order.' using errcode = '42501';
  end if;

  -- Latest work on the item (delivered/approved/published/in-flight) is the original.
  select * into v_original
  from public.production_jobs pj
  where pj.order_item_id = p_order_item_id
  order by case pj.status when 'delivered' then 0 when 'completed' then 0 when 'manager_approved' then 1 when 'published' then 1 else 2 end,
           pj.created_at desc
  limit 1;

  if v_original.id is null then
    raise exception 'No production job exists for this order item.' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.job_revision_requests rr
    where rr.original_job_id = v_original.id
      and rr.status in ('open','scheduled','submitted')
  ) then
    raise exception 'An open revision already exists for this job.' using errcode = '22023';
  end if;

  insert into public.production_jobs
    (order_item_id, job_type, title, status, classification, created_from,
     revision_of_job_id, revision_of_order_id, created_by)
  values
    (p_order_item_id, v_original.job_type, 'Revision: ' || v_original.title,
     'queued', 'revision', 'revision', v_original.id, v_order.id, auth.uid())
  returning * into v_revision;

  insert into public.job_revision_requests
    (job_id, order_id, quote_id, original_job_id, revision_job_id, requested_by,
     reason_code, notes, status)
  values
    (v_original.id, v_order.id, v_quote.id, v_original.id, v_revision.id, auth.uid(),
     p_reason_code, p_notes, 'open')
  returning * into v_request;

  v_notified := array_remove(array[
    v_original.leader_checked_by,
    (select sp.profile_id
       from public.job_assignments ja
       join public.staff_profiles sp on sp.id = ja.staff_profile_id
      where ja.job_id = v_original.id and ja.assignment_role = 'leader'
        and ja.unassigned_at is null
      limit 1),
    public.job_account_manager(v_order.account_id)
  ], null);

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', v_revision.id, 'job.revision_requested', 'customer_revision', auth.uid(), 'customer',
     'job.revision_requested:' || v_revision.id::text,
     jsonb_build_object(
       'original_job_id', v_original.id,
       'original_job_reference', v_original.job_reference,
       'order_id', v_order.id,
       'quote_id', v_quote.id,
       'reason_code', p_reason_code,
       'notes', p_notes,
       'revision_reference', v_revision.revision_reference))
  on conflict (idempotency_key) do nothing;

  perform public.notify_profiles(
    v_notified,
    'job.revision_requested',
    jsonb_build_object(
      'job_id', v_revision.id,
      'job_reference', v_revision.job_reference,
      'revision_reference', v_revision.revision_reference,
      'original_job_id', v_original.id,
      'order_id', v_order.id,
      'reason_code', p_reason_code,
      'notes', p_notes,
      'action', 'Review and execute the customer revision'),
    'job.revision_requested:' || v_revision.id::text
  );

  return jsonb_build_object(
    'revision_job_id', v_revision.id,
    'job_reference', v_revision.job_reference,
    'revision_reference', v_revision.revision_reference,
    'revision_request_id', v_request.id,
    'status', v_revision.status,
    'original_job_id', v_original.id
  );
end;

$$;

revoke all on function public.request_job_revision(uuid, text, text) from public, anon;
grant execute on function public.request_job_revision(uuid, text, text) to authenticated, service_role;
