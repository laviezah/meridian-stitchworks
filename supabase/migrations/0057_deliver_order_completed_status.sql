-- 0057_deliver_order_completed_status.sql
-- The orders status allow-list uses 'completed', not 'fulfilled'. Delivery now
-- closes the order as completed once every job on it is delivered/completed.
create or replace function public.support_deliver_job(
  p_job_id uuid,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$

declare
  v_job public.production_jobs;
  v_order_id uuid;
  v_pending int;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not (public.is_admin() or public.has_role('support')) then
    raise exception 'Only Support or an Admin can mark delivery.' using errcode = '42501';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  if v_job.status <> 'published' then
    raise exception 'Only published jobs can be delivered (status %).', v_job.status using errcode = '22023';
  end if;

  update public.production_jobs
     set status = 'delivered',
         delivered_submission_id = v_job.published_submission_id,
         delivered_at = now(),
         delivered_by = auth.uid(),
         updated_at = now()
   where id = p_job_id;

  v_order_id := (select order_id from public.order_items where id = v_job.order_item_id);

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.delivered', 'support_deliver', auth.uid(), 'staff',
     'job.delivered:' || p_job_id::text,
     jsonb_build_object('note', p_note, 'submission_id', v_job.published_submission_id))
  on conflict (idempotency_key) do nothing;

  -- Fulfil the order when every job on it is delivered/completed/cancelled.
  select count(*) into v_pending
  from public.production_jobs pj
  join public.order_items oi on oi.id = pj.order_item_id
  where oi.order_id = v_order_id
    and pj.status not in ('delivered','completed','cancelled');

  if v_pending = 0 then
    update public.orders
       set status = 'completed', updated_at = now()
     where id = v_order_id and status <> 'fulfilled';
  end if;

  return jsonb_build_object('status', 'delivered', 'order_id', v_order_id);
end;

$$;

revoke all on function public.support_deliver_job(uuid, text) from public, anon;
grant execute on function public.support_deliver_job(uuid, text) to authenticated, service_role;
