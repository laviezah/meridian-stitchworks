-- Meridian Stitchworks — Phase 2.3: read-only admin review-queue view
--
-- Aggregates the existing verification, identity-group, membership, order and
-- event data into one admin-only queue. It does not create a new verification
-- system and does not change any status. Order history, account status, email
-- confirmation and group status are contextual only.

create or replace function public.admin_business_verification_queue()
returns table (
  account_id uuid,
  name text,
  account_created_at timestamptz,
  verification_status text,
  decided_at timestamptz,
  decided_by uuid,
  reason text,
  notes text,
  group_id uuid,
  group_status text,
  owner_email text,
  owner_name text,
  order_count int,
  latest_order_at timestamptz,
  business_name text,
  phone text,
  address text,
  email_domain text,
  provenance text,
  provenance_basis text,
  events jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
with accounts as (
  select a.id, a.name, a.created_at
  from public.customer_accounts a
),
ver as (
  select * from public.customer_business_verifications
),
sig as (
  select * from public.customer_identity_signals
),
owner as (
  select distinct on (m.account_id) m.account_id, p.email, p.full_name
  from public.customer_account_memberships m
  join public.profiles p on p.id = m.profile_id
  where m.role in ('owner', 'primary_owner')
  order by m.account_id, m.created_at
),
grp as (
  select distinct on (gm.account_id) gm.account_id, gm.group_id, g.status
  from public.customer_identity_group_members gm
  join public.customer_identity_groups g on g.id = gm.group_id
  order by gm.account_id, gm.group_id
),
ord as (
  select account_id, count(*)::int order_count, max(created_at) latest_order_at
  from public.orders
  group by account_id
),
ev as (
  select account_id, jsonb_agg(jsonb_build_object(
    'id', id,
    'from_status', from_status,
    'to_status', to_status,
    'reason', reason,
    'source', source,
    'actor_profile_id', actor_profile_id,
    'notes', notes,
    'created_at', created_at
  ) order by id desc) events
  from public.customer_business_verification_events
  group by account_id
)
select
  a.id,
  a.name,
  a.created_at,
  coalesce(v.status, 'no_record'),
  v.decided_at,
  v.decided_by,
  v.reason,
  v.notes,
  grp.group_id,
  grp.status,
  o.email,
  o.full_name,
  coalesce(ord.order_count, 0),
  ord.latest_order_at,
  s.business_name,
  s.phone,
  s.address,
  s.email_domain,
  case
    when o.email is null then 'uncertain'
    when (
      o.email ilike '%@example.com'
      or o.email ilike '%@test.%'
      or o.email ilike '%@mailinator%'
      or o.email ~* '(test|acc|oqbl|ss1|retry|dup|p2)'
    ) and a.created_at >= timestamptz '2026-12-01 00:00:00+00' then 'test_created'
    when a.created_at < timestamptz '2026-12-01 00:00:00+00' then 'legacy'
    else 'uncertain'
  end,
  case
    when o.email is null then 'no owner email available'
    when (
      o.email ilike '%@example.com'
      or o.email ilike '%@test.%'
      or o.email ilike '%@mailinator%'
      or o.email ~* '(test|acc|oqbl|ss1|retry|dup|p2)'
    ) and a.created_at >= timestamptz '2026-12-01 00:00:00+00' then 'synthetic test-owner email created in the test period'
    when a.created_at < timestamptz '2026-12-01 00:00:00+00' then 'account created before the Phase 2 test period'
    else 'creation date and owner evidence do not establish provenance'
  end,
  coalesce(ev.events, '[]'::jsonb)
from accounts a
left join ver v on v.account_id = a.id
left join sig s on s.account_id = a.id
left join owner o on o.account_id = a.id
left join grp on grp.account_id = a.id
left join ord on ord.account_id = a.id
left join ev on ev.account_id = a.id;
$$;

revoke all on function public.admin_business_verification_queue() from public;
revoke all on function public.admin_business_verification_queue() from anon;
grant execute on function public.admin_business_verification_queue() to authenticated;
alter function public.admin_business_verification_queue() owner to postgres;
