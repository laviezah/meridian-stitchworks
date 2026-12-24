-- 0046_production_workflow_schema.sql
-- Production job lifecycle, assignments, revisions, submission versions and
-- event auditing. Forward-only; objects created here are used by 0047 RPCs.
--
-- Scope rules implemented here:
--  * A job belongs to exactly one confirmed order item (auto-created when the
--    order item is inserted; revision jobs are additional and linked).
--  * Manager assigns the Leader; the Leader assigns the Designer. Direct
--    authenticated writes to job_assignments are removed; RPCs (SECURITY
--    DEFINER) own assignment.
--  * Production jobs are append-oriented through RPCs; customers/managers see
--    their scope through RLS.
--  * workflow_events becomes RLS-protected and append-only.

-- ── Leader role (the schema previously had admin/manager/production/support) ──
alter table public.system_roles drop constraint if exists system_roles_key_check;
alter table public.system_roles
  add constraint system_roles_key_check check (key in (
    'admin','manager','support','production','leader'
  ));

do $$
begin
  if not exists (select 1 from public.system_roles where key = 'leader') then
    insert into public.system_roles (key, label) values ('leader', 'Leader');
  end if;
end $$;

-- ── production_jobs: classification, lineage, approval/publish milestones ──
alter table public.production_jobs
  add column if not exists classification text,
  add column if not exists revision_of_job_id uuid references public.production_jobs(id) on delete set null,
  add column if not exists revision_of_order_id uuid references public.orders(id) on delete set null,
  add column if not exists revision_reference text,
  add column if not exists current_submission_id uuid,
  add column if not exists approved_submission_id uuid,
  add column if not exists published_submission_id uuid,
  add column if not exists delivered_submission_id uuid,
  add column if not exists leader_checked_at timestamptz,
  add column if not exists leader_checked_by uuid,
  add column if not exists manager_approved_at timestamptz,
  add column if not exists manager_approved_by uuid,
  add column if not exists published_at timestamptz,
  add column if not exists published_by uuid,
  add column if not exists delivered_at timestamptz,
  add column if not exists delivered_by uuid,
  add column if not exists rejection_reason text,
  add column if not exists approval_note text,
  add column if not exists leader_check_results jsonb,
  add column if not exists created_from text not null default 'manual',
  add column if not exists job_reference text;

update public.production_jobs set classification = 'new' where classification is null;
update public.production_jobs set created_from = 'order_item_auto' where created_from = 'manual' and order_item_id is not null;

-- References: JOB-0001 for every job; RE-0001 for genuine revisions.
create sequence if not exists public.job_ref_seq;
create sequence if not exists public.re_ref_seq;

update public.production_jobs
   set job_reference = 'JOB-' || lpad(nextval('public.job_ref_seq')::text, 4, '0')
 where job_reference is null;

alter table public.production_jobs alter column job_reference set not null;
create unique index if not exists production_jobs_job_reference_uq
  on public.production_jobs (job_reference);
create unique index if not exists production_jobs_revision_reference_uq
  on public.production_jobs (revision_reference) where revision_reference is not null;
create unique index if not exists production_jobs_auto_item_uq
  on public.production_jobs (order_item_id) where created_from = 'order_item_auto';
create index if not exists production_jobs_order_item_idx
  on public.production_jobs (order_item_id);
create index if not exists production_jobs_status_idx
  on public.production_jobs (status);

alter table public.production_jobs drop constraint if exists production_jobs_status_check;
alter table public.production_jobs
  add constraint production_jobs_status_check check (status in (
    'queued','assigned','in_progress','submitted_for_review','leader_checked',
    'manager_approved','published','delivered','completed','approved',
    'blocked','revision_requested','cancelled'
  ));
alter table public.production_jobs drop constraint if exists production_jobs_classification_check;
alter table public.production_jobs
  add constraint production_jobs_classification_check check (classification in ('new','edit','revision','free'));
alter table public.production_jobs drop constraint if exists production_jobs_created_from_check;
alter table public.production_jobs
  add constraint production_jobs_created_from_check check (created_from in ('order_item_auto','manual','revision'));

-- ── job_assignments: record whether the assignee is the Leader or Designer ──
alter table public.job_assignments
  add column if not exists assignment_role text;
update public.job_assignments set assignment_role = 'designer' where assignment_role is null;
alter table public.job_assignments alter column assignment_role set default 'designer';
alter table public.job_assignments drop constraint if exists job_assignments_assignment_role_check;
alter table public.job_assignments
  add constraint job_assignments_assignment_role_check check (assignment_role in ('leader','designer'));

-- Assignment ownership moves to RPCs (Manager→Leader, Leader→Designer).
drop policy if exists job_assignments_insert_scoped on public.job_assignments;
drop policy if exists job_assignments_update_scoped on public.job_assignments;
revoke insert, update, delete on public.job_assignments from authenticated, anon;
grant select on public.job_assignments to authenticated;

-- ── job_revision_requests: link to order/quote/original/revised job ──
alter table public.job_revision_requests
  add column if not exists order_id uuid references public.orders(id) on delete set null,
  add column if not exists quote_id uuid references public.quotes(id) on delete set null,
  add column if not exists original_job_id uuid references public.production_jobs(id) on delete set null,
  add column if not exists revision_job_id uuid references public.production_jobs(id) on delete set null,
  add column if not exists status text,
  add column if not exists resolved_at timestamptz;

update public.job_revision_requests
   set original_job_id = coalesce(original_job_id, job_id),
       status = 'closed',
       resolved_at = coalesce(resolved_at, created_at)
 where original_job_id is not null or job_id is not null;

alter table public.job_revision_requests
  add constraint job_revision_requests_status_check check (
    status is null or status in ('open','scheduled','submitted','approved','rejected','closed')
  );
create unique index if not exists job_revision_requests_open_uq
  on public.job_revision_requests (original_job_id)
  where status in ('open','scheduled','submitted');
create index if not exists job_revision_requests_order_idx
  on public.job_revision_requests (order_id);

alter table public.job_revision_requests enable row level security;
drop policy if exists job_revision_requests_select_scoped on public.job_revision_requests;
create policy job_revision_requests_select_scoped on public.job_revision_requests
  for select to authenticated
  using (
    public.is_admin()
    or (order_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid()))
    or (order_id in (select mca.account_id from public.manager_client_assignments mca
                     where mca.manager_profile_id = auth.uid() and mca.status = 'active'))
  );
revoke insert, update, delete on public.job_revision_requests from authenticated, anon;
grant select on public.job_revision_requests to authenticated;

-- ── job_submission_versions: immutable submissions (files hang off this id) ──
create table if not exists public.job_submission_versions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  submitted_by uuid not null,
  note text,
  status text not null default 'submitted'
    check (status in ('submitted','leader_checked','manager_approved','published','superseded','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists job_submission_versions_job_idx
  on public.job_submission_versions (job_id, created_at desc);

alter table public.job_submission_versions enable row level security;
drop policy if exists job_submission_versions_select_scoped on public.job_submission_versions;
create policy job_submission_versions_select_scoped on public.job_submission_versions
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      where pj.id = job_submission_versions.job_id
        and (public.job_assigned_to_me(pj.id)
             or public.job_order_account_id(pj.id) in (select public.managed_account_ids()))
    )
  );
revoke insert, update, delete on public.job_submission_versions from authenticated, anon;
grant select on public.job_submission_versions to authenticated;

-- ── Production references and auto-creation of one job per order item ──
create or replace function public.production_jobs_set_reference()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.job_reference is null then
    new.job_reference := 'JOB-' || lpad(nextval('public.job_ref_seq')::text, 4, '0');
  end if;
  if new.classification = 'revision' and new.revision_reference is null then
    new.revision_reference := 'RE-' || lpad(nextval('public.re_ref_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists production_jobs_set_reference_trg on public.production_jobs;
create trigger production_jobs_set_reference_trg
  before insert on public.production_jobs
  for each row execute function public.production_jobs_set_reference();

-- One auto job per order item, created when the item is inserted (the order
-- itself may be committed before its items in the same transaction).
create or replace function public.order_items_create_production_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.production_jobs
    (order_item_id, job_type, title, status, classification, created_from)
  select new.id,
    case lower(coalesce(new.service_category, ''))
      when 'digitizing' then 'digitizing'
      when 'vector' then 'vector_art'
      when 'vector_art' then 'vector_art'
      when 'patch' then 'patch_prep'
      when 'patches' then 'patch_prep'
      else 'digitizing'
    end,
    coalesce(nullif(new.description, ''), 'Order item ' || new.id::text),
    'queued',
    'new',
    'order_item_auto'
  where not exists (
    select 1 from public.production_jobs pj
    where pj.order_item_id = new.id and pj.created_from = 'order_item_auto'
  );
  return new;
end;
$$;

drop trigger if exists order_items_create_production_job_trg on public.order_items;
create trigger order_items_create_production_job_trg
  after insert on public.order_items
  for each row execute function public.order_items_create_production_job();

-- ── workflow_events: RLS, least privilege, append-only ──
alter table public.workflow_events enable row level security;
revoke all on public.workflow_events from anon, authenticated;
grant select on public.workflow_events to authenticated;

drop policy if exists workflow_events_select_scoped on public.workflow_events;
create policy workflow_events_select_scoped on public.workflow_events
  for select to authenticated
  using (
    public.is_admin()
    or (
      entity_type = 'production_job'
      and (
        public.job_assigned_to_me(entity_id)
        or public.job_order_account_id(entity_id) in (select public.managed_account_ids())
      )
    )
    or (
      entity_type = 'quote_request'
      and exists (
        select 1 from public.quote_requests qr
        where qr.id = workflow_events.entity_id
          and (
            qr.submitted_by_profile_id = auth.uid()
            or qr.account_id in (select m.account_id from public.customer_account_memberships m where m.profile_id = auth.uid())
            or qr.account_id in (select mca.account_id from public.manager_client_assignments mca
                                 where mca.manager_profile_id = auth.uid() and mca.status = 'active')
          )
      )
    )
  );

create or replace function public.workflow_events_append_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('service_role','postgres') then
    raise exception 'workflow_events is append-only' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists workflow_events_append_only_trg on public.workflow_events;
create trigger workflow_events_append_only_trg
  before update or delete on public.workflow_events
  for each row execute function public.workflow_events_append_only();