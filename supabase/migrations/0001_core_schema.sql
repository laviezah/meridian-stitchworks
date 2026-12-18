-- ============================================================
-- Meridian Stitchworks — core schema (Phase 1)
-- One PostgreSQL database per environment. This is the schema
-- source of truth per architecture.md §6 and platform-spec.md §8.
-- Apply with: supabase db push  (reviewed, forward-only migrations)
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- Shared helpers
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- Profiles / identity
-- ------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  identity_kind text not null default 'customer'
    check (identity_kind in ('customer','staff')),
  full_name text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (email);
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- Roles (trusted server records only)
-- ------------------------------------------------------------
create table public.system_roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key in ('admin','manager','support','production')),
  label text not null
);

create table public.user_role_assignments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.system_roles(id) on delete cascade,
  granted_by uuid references public.profiles(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (profile_id, role_id)
);
create index user_role_assignments_profile_idx on public.user_role_assignments (profile_id);

-- ------------------------------------------------------------
-- Customer accounts and memberships
-- ------------------------------------------------------------
create table public.customer_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique,
  status text not null default 'active'
    check (status in ('active','suspended','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger customer_accounts_set_updated_at before update on public.customer_accounts
  for each row execute function public.set_updated_at();

create table public.customer_account_memberships (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'user' check (role in ('owner','admin','user')),
  created_at timestamptz not null default now(),
  unique (account_id, profile_id)
);
create index customer_account_memberships_profile_idx on public.customer_account_memberships (profile_id);

-- Admin-reviewed grouping of accounts verified to be the same business
-- identity. Prevents duplicate automatic welcome-trial claims.
create table public.customer_identity_groups (
  id uuid primary key default gen_random_uuid(),
  label text,
  status text not null default 'provisional'
    check (status in ('provisional','confirmed','split')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.customer_identity_group_members (
  group_id uuid not null references public.customer_identity_groups(id) on delete cascade,
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  primary key (group_id, account_id)
);

-- ------------------------------------------------------------
-- Staff profiles and skills
-- ------------------------------------------------------------
create table public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  display_name text not null,
  status text not null default 'active'
    check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger staff_profiles_set_updated_at before update on public.staff_profiles
  for each row execute function public.set_updated_at();

create table public.staff_skills (
  id uuid primary key default gen_random_uuid(),
  staff_profile_id uuid not null references public.staff_profiles(id) on delete cascade,
  skill text not null check (skill in ('digitizing','vector_art','patch_prep')),
  is_active boolean not null default true,
  unique (staff_profile_id, skill)
);
create index staff_skills_skill_idx on public.staff_skills (skill) where is_active;

create table public.staff_availability (
  id uuid primary key default gen_random_uuid(),
  staff_profile_id uuid not null unique references public.staff_profiles(id) on delete cascade,
  timezone text not null default 'America/Chicago',
  work_start time not null default '09:00',
  work_end time not null default '17:00',
  max_hours_per_day numeric(5,2) not null default 8 check (max_hours_per_day > 0),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Manager <-> client assignments (drives all Manager visibility)
-- ------------------------------------------------------------
create table public.manager_client_assignments (
  id uuid primary key default gen_random_uuid(),
  manager_profile_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  assignment_type text not null default 'primary'
    check (assignment_type in ('primary','cover')),
  status text not null default 'active'
    check (status in ('active','ended')),
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  reason text,
  constraint manager_assignment_end_has_date
    check (status <> 'ended' or ended_at is not null)
);
create unique index manager_client_assignments_primary_idx
  on public.manager_client_assignments (account_id)
  where assignment_type = 'primary' and status = 'active';
create index manager_client_assignments_manager_idx
  on public.manager_client_assignments (manager_profile_id, status);

-- ------------------------------------------------------------
-- Quote requests (intake, not orders)
-- ------------------------------------------------------------
create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  submitted_by_profile_id uuid not null references public.profiles(id),
  category text not null check (category in ('digitizing','vector_art','patches')),
  status text not null default 'submitted'
    check (status in ('submitted','under_review','awaiting_customer_information','ready_to_quote','quote_sent','converted_to_order','closed','declined','expired')),
  contact_preference text check (contact_preference in ('email','phone','either')),
  requested_deadline date,
  project_notes text,
  assigned_manager_profile_id uuid references public.profiles(id),
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quote_requests_account_idx on public.quote_requests (account_id, created_at desc);
create index quote_requests_status_idx on public.quote_requests (status, created_at desc);
create trigger quote_requests_set_updated_at before update on public.quote_requests
  for each row execute function public.set_updated_at();

create table public.quote_request_items (
  id uuid primary key default gen_random_uuid(),
  quote_request_id uuid not null references public.quote_requests(id) on delete cascade,
  line_number integer not null,
  description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  specifications jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (quote_request_id, line_number)
);

create table public.quote_request_interactions (
  id uuid primary key default gen_random_uuid(),
  quote_request_id uuid not null references public.quote_requests(id) on delete cascade,
  channel text not null check (channel in ('call','email','meeting','note')),
  direction text not null check (direction in ('inbound','outbound')),
  summary text not null,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.profiles(id)
);

-- ------------------------------------------------------------
-- Quotes (logical offer) and immutable versions
-- ------------------------------------------------------------
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_request_id uuid not null unique references public.quote_requests(id) on delete cascade,
  current_version_id uuid,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger quotes_set_updated_at before update on public.quotes
  for each row execute function public.set_updated_at();

create table public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  version_number integer not null,
  status text not null default 'draft'
    check (status in ('draft','sent','accepted','declined','expired','superseded')),
  pricing_currency text not null default 'USD' check (pricing_currency = 'USD'),
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  shipping numeric(12,2) not null default 0 check (shipping >= 0),
  tax numeric(12,2) not null default 0 check (tax >= 0),
  total numeric(12,2) not null default 0 check (total >= 0),
  turnaround_text text,
  terms text,
  expires_at timestamptz,
  accepted_at timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (quote_id, version_number),
  unique (id, quote_id)
);
create index quote_versions_status_idx on public.quote_versions (status, expires_at desc);

create table public.quote_version_items (
  id uuid primary key default gen_random_uuid(),
  quote_version_id uuid not null references public.quote_versions(id) on delete cascade,
  line_number integer not null,
  quote_request_item_id uuid references public.quote_request_items(id),
  description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  pricing_mode text not null default 'priced' check (pricing_mode in ('priced','free_trial')),
  service_category text not null check (service_category in ('digitizing','vector_art','patches')),
  turnaround text,
  created_at timestamptz not null default now(),
  unique (quote_version_id, line_number),
  -- A trial line is always $0.00 and always Digitizing; priced lines must be > 0.
  constraint quote_trial_zero_amount check (pricing_mode <> 'free_trial' or amount = 0),
  constraint quote_priced_positive_amount check (pricing_mode <> 'priced' or amount > 0),
  constraint quote_trial_digitizing check (pricing_mode <> 'free_trial' or service_category = 'digitizing')
);

-- ------------------------------------------------------------
-- Orders (only after quote acceptance) and order items
-- ------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id),
  quote_version_id uuid not null,
  account_id uuid not null references public.customer_accounts(id),
  status text not null default 'confirmed'
    check (status in ('confirmed','in_production','quality_check','ready_for_delivery','completed','on_hold','cancelled')),
  total numeric(12,2) not null default 0 check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_one_per_quote unique (quote_id),
  -- The order must belong to the same quote as the accepted version, so the
  -- originating quote id is always traceable on the order.
  constraint order_version_belongs_to_quote
    foreign key (quote_version_id, quote_id)
    references public.quote_versions (id, quote_id)
);
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  quote_version_item_id uuid not null references public.quote_version_items(id),
  description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  pricing_mode text not null default 'priced' check (pricing_mode in ('priced','free_trial')),
  service_category text not null check (service_category in ('digitizing','vector_art','patches')),
  turnaround text,
  created_at timestamptz not null default now(),
  unique (order_id, quote_version_item_id)
);

-- ------------------------------------------------------------
-- Production jobs
-- ------------------------------------------------------------
create table public.production_jobs (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  job_type text not null check (job_type in ('digitizing','vector_art','patch_prep')),
  title text not null,
  status text not null default 'queued'
    check (status in ('queued','assigned','in_progress','submitted_for_review','approved','blocked','revision_requested','cancelled')),
  priority text not null default 'normal' check (priority in ('low','normal','high','rush')),
  due_at timestamptz,
  estimated_hours numeric(6,2),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index production_jobs_status_idx on public.production_jobs (status, due_at asc);
create trigger production_jobs_set_updated_at before update on public.production_jobs
  for each row execute function public.set_updated_at();

create table public.job_assignments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  staff_profile_id uuid not null references public.staff_profiles(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  unassigned_at timestamptz,
  unassigned_reason text,
  constraint job_assignment_unassigned_has_date
    check (unassigned_at is null or unassigned_at is not null)
);
create index job_assignments_job_idx on public.job_assignments (job_id);
create index job_assignments_staff_idx on public.job_assignments (staff_profile_id, unassigned_at);

create table public.job_dependencies (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  depends_on_job_id uuid not null references public.production_jobs(id) on delete cascade,
  unique (job_id, depends_on_job_id),
  constraint job_no_self_dependency check (job_id <> depends_on_job_id)
);

create table public.job_deliverable_requirements (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  label text not null,
  file_type text,
  purpose text,
  required boolean not null default true
);

create table public.job_checklists (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  item_text text not null,
  required boolean not null default true,
  sort_order integer not null default 0
);

create table public.job_checklist_results (
  id uuid primary key default gen_random_uuid(),
  job_checklist_id uuid not null references public.job_checklists(id) on delete cascade,
  checked_by uuid not null references public.profiles(id),
  checked_at timestamptz not null default now(),
  passed boolean not null
);

create table public.job_clarifications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  asked_by uuid not null references public.profiles(id),
  answered_by uuid references public.profiles(id),
  question text not null,
  answer text,
  status text not null default 'open' check (status in ('open','answered','closed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.job_revision_requests (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  requested_by uuid not null references public.profiles(id),
  reason_code text not null,
  notes text,
  created_at timestamptz not null default now()
);

create table public.job_time_entries (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  staff_profile_id uuid not null references public.staff_profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  minutes integer check (minutes >= 0),
  note text
);

-- ------------------------------------------------------------
-- Files (private Storage metadata)
-- ------------------------------------------------------------
create table public.stored_files (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'meridian-files',
  object_path text not null,
  purpose text not null check (purpose in ('artwork','work','proof','packet','handoff','receiving_photo','other')),
  parent_type text check (parent_type in ('quote_request','quote_version','order','job','partner_order')),
  parent_id uuid,
  visibility text not null default 'staff'
    check (visibility in ('customer','staff','partner','admin_only')),
  version integer not null default 1 check (version > 0),
  file_name text not null,
  mime_type text,
  size_bytes integer check (size_bytes >= 0),
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);
create index stored_files_parent_idx on public.stored_files (parent_type, parent_id);

-- ------------------------------------------------------------
-- Communication and audit
-- ------------------------------------------------------------
create table public.customer_messages (
  id uuid primary key default gen_random_uuid(),
  quote_request_id uuid not null references public.quote_requests(id) on delete cascade,
  sender_profile_id uuid not null references public.profiles(id),
  body text not null,
  is_customer_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.job_comments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  author_profile_id uuid not null references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  actor_profile_id uuid references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_events_entity_idx on public.activity_events (entity_type, entity_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_profile_id uuid not null references public.profiles(id) on delete cascade,
  event_key text not null,
  channel text not null check (channel in ('in_app','email')),
  status text not null default 'queued'
    check (status in ('queued','sent','failed','bounced')),
  dedupe_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_recipient_idx on public.notifications (recipient_profile_id, created_at desc);

-- ------------------------------------------------------------
-- Proofs
-- ------------------------------------------------------------
create table public.proofs (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  version integer not null check (version > 0),
  status text not null default 'published'
    check (status in ('draft','published','approved','changes_requested','archived')),
  stored_file_id uuid references public.stored_files(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (order_item_id, version)
);

create table public.proof_decisions (
  id uuid primary key default gen_random_uuid(),
  proof_id uuid not null references public.proofs(id) on delete cascade,
  profile_id uuid not null references public.profiles(id),
  decision text not null check (decision in ('approved','changes_requested')),
  notes text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Reuse lineage
-- ------------------------------------------------------------
create table public.design_lineage (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  source_order_item_id uuid references public.order_items(id),
  related_order_item_id uuid references public.order_items(id),
  relationship text not null default 'reuse',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Outsourced patch production
-- ------------------------------------------------------------
create table public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_email text,
  capabilities text,
  typical_lead_time text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.partner_orders (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references public.order_items(id) on delete cascade,
  partner_id uuid not null references public.partners(id),
  partner_reference text,
  lead_time_days integer check (lead_time_days >= 0),
  status text not null default 'draft'
    check (status in ('draft','ready_to_send','sent','partner_confirmed','in_production','shipped_by_partner','received','qc_passed','dispatched','delivered','on_hold','issue_open','cancelled')),
  reason text,
  sent_at timestamptz,
  received_at timestamptz,
  qc_passed_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger partner_orders_set_updated_at before update on public.partner_orders
  for each row execute function public.set_updated_at();
create index partner_orders_status_idx on public.partner_orders (status, created_at desc);

create table public.partner_handoffs (
  id uuid primary key default gen_random_uuid(),
  partner_order_id uuid not null unique references public.partner_orders(id) on delete cascade,
  handoff_snapshot jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  sent_channel text check (sent_channel in ('email','portal','other')),
  sent_by uuid not null references public.profiles(id)
);

create table public.receiving_checks (
  id uuid primary key default gen_random_uuid(),
  partner_order_id uuid not null unique references public.partner_orders(id) on delete cascade,
  quantity_received integer check (quantity_received >= 0),
  qc_result text not null check (qc_result in ('accepted','partially_accepted','rejected')),
  notes text,
  checked_by uuid not null references public.profiles(id),
  checked_at timestamptz not null default now()
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  partner_order_id uuid not null unique references public.partner_orders(id) on delete cascade,
  carrier text,
  tracking_number text,
  ship_to text,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  shipping_charge_usd numeric(12,2) check (shipping_charge_usd >= 0),
  shipping_on_us boolean not null default false
);

-- Admin-only partner cost table (separate so Manager policies never touch it).
create table public.partner_order_costs (
  id uuid primary key default gen_random_uuid(),
  partner_order_id uuid not null unique references public.partner_orders(id) on delete cascade,
  cost_pkr numeric(14,2) not null check (cost_pkr >= 0),
  currency text not null default 'PKR',
  entered_by uuid not null references public.profiles(id),
  entered_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Trial grants and eligibility
-- ------------------------------------------------------------
create table public.trial_grants (
  id uuid primary key default gen_random_uuid(),
  identity_group_id uuid references public.customer_identity_groups(id),
  account_id uuid not null references public.customer_accounts(id),
  quote_version_item_id uuid references public.quote_version_items(id),
  grant_type text not null check (grant_type in ('automatic_welcome','discretionary')),
  granted_by uuid references public.profiles(id),
  reason text,
  created_at timestamptz not null default now()
);
-- Automatic welcome trial is unique per verified business identity.
create unique index trial_grants_automatic_identity_unique
  on public.trial_grants (identity_group_id)
  where grant_type = 'automatic_welcome' and identity_group_id is not null;

-- ------------------------------------------------------------
-- Admin-configured assignment rules (P2, designed now)
-- ------------------------------------------------------------
create table public.assignment_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  rules jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.system_roles enable row level security;
alter table public.user_role_assignments enable row level security;
alter table public.customer_accounts enable row level security;
alter table public.customer_account_memberships enable row level security;
alter table public.customer_identity_groups enable row level security;
alter table public.customer_identity_group_members enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.staff_skills enable row level security;
alter table public.staff_availability enable row level security;
alter table public.manager_client_assignments enable row level security;
alter table public.quote_requests enable row level security;
alter table public.quote_request_items enable row level security;
alter table public.quote_request_interactions enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_versions enable row level security;
alter table public.quote_version_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.production_jobs enable row level security;
alter table public.job_assignments enable row level security;
alter table public.job_dependencies enable row level security;
alter table public.job_deliverable_requirements enable row level security;
alter table public.job_checklists enable row level security;
alter table public.job_checklist_results enable row level security;
alter table public.job_clarifications enable row level security;
alter table public.job_revision_requests enable row level security;
alter table public.job_time_entries enable row level security;
alter table public.stored_files enable row level security;
alter table public.customer_messages enable row level security;
alter table public.job_comments enable row level security;
alter table public.activity_events enable row level security;
alter table public.notifications enable row level security;
alter table public.proofs enable row level security;
alter table public.proof_decisions enable row level security;
alter table public.design_lineage enable row level security;
alter table public.partners enable row level security;
alter table public.partner_orders enable row level security;
alter table public.partner_handoffs enable row level security;
alter table public.receiving_checks enable row level security;
alter table public.shipments enable row level security;
alter table public.partner_order_costs enable row level security;
alter table public.trial_grants enable row level security;
alter table public.assignment_rules enable row level security;

-- Helper: is the current user a staff profile with the given role key?
create or replace function public.has_role(role_key text)
returns boolean
language sql stable
as $$
  select exists (
    select 1
    from public.user_role_assignments ura
    join public.system_roles sr on sr.id = ura.role_id
    where ura.profile_id = auth.uid()
      and sr.key = role_key
      and ura.revoked_at is null
  );
$$;

-- Helper: is the current user an Admin?
create or replace function public.is_admin()
returns boolean
language sql stable
as $$
  select public.has_role('admin');
$$;

-- Helper: active manager assignment for a customer account.
create or replace function public.managed_account_ids()
returns setof uuid
language sql stable
as $$
  select mca.account_id
  from public.manager_client_assignments mca
  where mca.manager_profile_id = auth.uid()
    and mca.status = 'active';
$$;

-- --- profiles: users read/update their own; staff/admin see staff profiles ---
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_select_staff on public.profiles
  for select to authenticated using (public.has_role('production') or public.has_role('admin'));
create policy profiles_update_admin on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- system roles / assignments ---
create policy system_roles_select_authenticated on public.system_roles
  for select to authenticated using (true);
create policy user_role_assignments_admin_all on public.user_role_assignments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- customer accounts / memberships ---
create policy customer_accounts_select_member on public.customer_accounts
  for select to authenticated
  using (
    exists (select 1 from public.customer_account_memberships m
            where m.account_id = customer_accounts.id and m.profile_id = auth.uid())
    or public.is_admin()
  );
create policy customer_accounts_update_admin on public.customer_accounts
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy memberships_select_own on public.customer_account_memberships
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());
create policy memberships_admin_all on public.customer_account_memberships
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy identity_groups_admin on public.customer_identity_groups
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy identity_group_members_admin on public.customer_identity_group_members
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- staff ---
create policy staff_profiles_select_staff on public.staff_profiles
  for select to authenticated using (public.has_role('production') or public.has_role('admin') or public.has_role('manager'));
create policy staff_profiles_admin_all on public.staff_profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy staff_skills_select_staff on public.staff_skills
  for select to authenticated using (public.has_role('production') or public.has_role('manager') or public.has_role('admin'));
create policy staff_skills_admin_all on public.staff_skills
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy staff_availability_select_staff on public.staff_availability
  for select to authenticated using (public.has_role('production') or public.has_role('manager') or public.has_role('admin'));
create policy staff_availability_admin_all on public.staff_availability
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- manager assignments ---
create policy manager_assignments_select_self on public.manager_client_assignments
  for select to authenticated
  using (manager_profile_id = auth.uid() or public.is_admin());
create policy manager_assignments_admin_all on public.manager_client_assignments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- quote requests / items / interactions ---
create policy quote_requests_select_account_or_admin on public.quote_requests
  for select to authenticated
  using (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    or account_id in (select managed_account_ids())
    or public.is_admin()
  );
create policy quote_requests_insert_account_member on public.quote_requests
  for insert to authenticated
  with check (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    and submitted_by_profile_id = auth.uid()
  );
create policy quote_requests_update_admin_or_manager on public.quote_requests
  for update to authenticated
  using (public.is_admin() or account_id in (select managed_account_ids()))
  with check (public.is_admin() or account_id in (select managed_account_ids()));

create policy quote_request_items_select on public.quote_request_items
  for select to authenticated
  using (
    exists (select 1 from public.quote_requests qr
            where qr.id = quote_request_items.quote_request_id
              and (qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or qr.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

create policy quote_request_interactions_select on public.quote_request_interactions
  for select to authenticated
  using (
    exists (select 1 from public.quote_requests qr
            where qr.id = quote_request_interactions.quote_request_id
              and (qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or qr.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

-- --- quotes / versions / items ---
create policy quotes_select on public.quotes
  for select to authenticated
  using (
    exists (select 1 from public.quote_requests qr
            where qr.id = quotes.quote_request_id
              and (qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or qr.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

create policy quote_versions_select on public.quote_versions
  for select to authenticated
  using (
    exists (select 1 from public.quotes q
            join public.quote_requests qr on qr.id = q.quote_request_id
            where q.id = quote_versions.quote_id
              and (qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or qr.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

create policy quote_version_items_select on public.quote_version_items
  for select to authenticated
  using (
    exists (select 1 from public.quote_versions qv
            join public.quotes q on q.id = qv.quote_id
            join public.quote_requests qr on qr.id = q.quote_request_id
            where qv.id = quote_version_items.quote_version_id
              and (qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or qr.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

-- quote writes: only admin/manager with quote capability (enforced in app; RLS admin/manager scoped)
create policy quote_versions_insert_manager_admin on public.quote_versions
  for insert to authenticated
  with check (public.is_admin() or public.has_role('manager'));
create policy quote_versions_update_manager_admin on public.quote_versions
  for update to authenticated
  using (public.is_admin() or public.has_role('manager'))
  with check (public.is_admin() or public.has_role('manager'));

-- --- orders / order items ---
create policy orders_select on public.orders
  for select to authenticated
  using (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    or account_id in (select managed_account_ids())
    or public.is_admin()
  );
create policy order_items_select on public.order_items
  for select to authenticated
  using (
    exists (select 1 from public.orders o
            where o.id = order_items.order_id
              and (o.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or o.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

-- --- production jobs ---
create policy production_jobs_select_staff on public.production_jobs
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = production_jobs.id
              and sp.profile_id = auth.uid()
              and ja.unassigned_at is null)
    or public.has_role('manager')
    or public.is_admin()
  );
create policy production_jobs_insert_manager_admin on public.production_jobs
  for insert to authenticated
  with check (public.has_role('manager') or public.is_admin());
create policy production_jobs_update_manager_admin on public.production_jobs
  for update to authenticated
  using (public.has_role('manager') or public.is_admin())
  with check (public.has_role('manager') or public.is_admin());

create policy job_assignments_select on public.job_assignments
  for select to authenticated
  using (
    exists (select 1 from public.staff_profiles sp
            where sp.id = job_assignments.staff_profile_id and sp.profile_id = auth.uid())
    or public.has_role('manager')
    or public.is_admin()
  );
create policy job_assignments_insert_manager_admin on public.job_assignments
  for insert to authenticated
  with check (public.has_role('manager') or public.is_admin());
create policy job_assignments_update_manager_admin on public.job_assignments
  for update to authenticated
  using (public.has_role('manager') or public.is_admin())
  with check (public.has_role('manager') or public.is_admin());

create policy job_clarifications_select on public.job_clarifications
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = job_clarifications.job_id
              and sp.profile_id = auth.uid()
              and ja.unassigned_at is null)
    or public.has_role('manager')
    or public.is_admin()
  );
create policy job_clarifications_insert_staff on public.job_clarifications
  for insert to authenticated
  with check (
    asked_by = auth.uid()
    and exists (select 1 from public.job_assignments ja
                join public.staff_profiles sp on sp.id = ja.staff_profile_id
                where ja.job_id = job_clarifications.job_id
                  and sp.profile_id = auth.uid()
                  and ja.unassigned_at is null)
  );
create policy job_clarifications_update_manager_admin on public.job_clarifications
  for update to authenticated
  using (public.has_role('manager') or public.is_admin())
  with check (public.has_role('manager') or public.is_admin());

create policy job_revision_requests_select on public.job_revision_requests
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = job_revision_requests.job_id
              and sp.profile_id = auth.uid()
              and ja.unassigned_at is null)
    or public.has_role('manager')
    or public.is_admin()
  );

create policy job_comments_select on public.job_comments
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = job_comments.job_id
              and sp.profile_id = auth.uid()
              and ja.unassigned_at is null)
    or public.has_role('manager')
    or public.is_admin()
  );

create policy customer_messages_select on public.customer_messages
  for select to authenticated
  using (
    exists (select 1 from public.quote_requests qr
            where qr.id = customer_messages.quote_request_id
              and (qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or qr.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

create policy stored_files_select on public.stored_files
  for select to authenticated
  using (
    visibility = 'customer'
    or visibility = 'admin_only' and public.is_admin()
    or public.has_role('manager')
    or public.has_role('production')
  );
create policy stored_files_insert_staff_admin on public.stored_files
  for insert to authenticated
  with check (public.has_role('production') or public.has_role('manager') or public.is_admin());
create policy stored_files_update_admin on public.stored_files
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy activity_events_admin_select on public.activity_events
  for select to authenticated using (public.is_admin());

create policy notifications_select_own on public.notifications
  for select to authenticated using (recipient_profile_id = auth.uid());

create policy proofs_select on public.proofs
  for select to authenticated
  using (
    exists (select 1 from public.order_items oi
            join public.orders o on o.id = oi.order_id
            where oi.id = proofs.order_item_id
              and (o.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or o.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );
create policy proof_decisions_select on public.proof_decisions
  for select to authenticated
  using (
    exists (select 1 from public.proofs p
            join public.order_items oi on oi.id = p.order_item_id
            join public.orders o on o.id = oi.order_id
            where p.id = proof_decisions.proof_id
              and (o.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
                   or o.account_id in (select managed_account_ids())
                   or public.is_admin()))
  );

create policy partners_select_admin_manager on public.partners
  for select to authenticated
  using (public.is_admin() or public.has_role('manager'));
create policy partners_admin_all on public.partners
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy partner_orders_select_manager_admin on public.partner_orders
  for select to authenticated
  using (
    exists (select 1 from public.order_items oi
            join public.orders o on o.id = oi.order_id
            where oi.id = partner_orders.order_item_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );
create policy partner_orders_insert_manager_admin on public.partner_orders
  for insert to authenticated
  with check (public.has_role('manager') or public.is_admin());
create policy partner_orders_update_manager_admin on public.partner_orders
  for update to authenticated
  using (public.has_role('manager') or public.is_admin())
  with check (public.has_role('manager') or public.is_admin());

create policy partner_handoffs_select_manager_admin on public.partner_handoffs
  for select to authenticated
  using (
    exists (select 1 from public.partner_orders po
            join public.order_items oi on oi.id = po.order_item_id
            join public.orders o on o.id = oi.order_id
            where po.id = partner_handoffs.partner_order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );

create policy receiving_checks_select_manager_admin on public.receiving_checks
  for select to authenticated
  using (
    exists (select 1 from public.partner_orders po
            join public.order_items oi on oi.id = po.order_item_id
            join public.orders o on o.id = oi.order_id
            where po.id = receiving_checks.partner_order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );

create policy shipments_select_manager_admin on public.shipments
  for select to authenticated
  using (
    exists (select 1 from public.partner_orders po
            join public.order_items oi on oi.id = po.order_item_id
            join public.orders o on o.id = oi.order_id
            where po.id = shipments.partner_order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );

-- partner_order_costs: Admin only, no insert/update policy for others.
create policy partner_order_costs_admin_all on public.partner_order_costs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy trial_grants_select_admin_manager on public.trial_grants
  for select to authenticated
  using (public.is_admin() or public.has_role('manager'));
create policy trial_grants_insert_admin on public.trial_grants
  for insert to authenticated with check (public.is_admin());

create policy assignment_rules_admin_all on public.assignment_rules
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------
-- Triggers to maintain quote current_version_id and order idempotency
-- ------------------------------------------------------------
create or replace function public.set_quote_current_version()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'accepted' and new.accepted_at is null then
    new.accepted_at := now();
  end if;
  return new;
end;
$$;

create trigger quote_versions_set_accepted before update on public.quote_versions
  for each row when (new.status = 'accepted' and old.status is distinct from 'accepted')
  execute function public.set_quote_current_version();

-- Keep quotes.current_version_id pointing at the newest version.
create or replace function public.sync_quote_current_version()
returns trigger
language plpgsql
as $$
declare
  v_quote_id uuid;
begin
  v_quote_id := coalesce(new.quote_id, old.quote_id);
  update public.quotes q
  set current_version_id = (
    select id from public.quote_versions
    where quote_id = v_quote_id
    order by version_number desc
    limit 1
  )
  where q.id = v_quote_id;
  return null;
end;
$$;

create trigger quote_versions_sync_current
  after insert or update on public.quote_versions
  for each row execute function public.sync_quote_current_version();
