-- 0037_sequential_references.sql
-- Sequential human references for quote requests (QT-0001), orders (OR-0001)
-- and revisions (RE-0001). Prior references (MSW-xxxxxxxx) remain valid but new
-- records get sequential QT/OR/RE prefixes via triggers. Forward-only; does not
-- edit applied migrations. Sequences start at 1 so the first new record is QT-0001.

-- Sequences
create sequence if not exists public.qt_ref_seq start with 1 increment by 1;
create sequence if not exists public.or_ref_seq start with 1 increment by 1;
create sequence if not exists public.re_ref_seq start with 1 increment by 1;

-- Helper: format a sequence number as a zero-padded 4-digit prefix.
create or replace function public.ref_prefix(p_prefix text, p_seq bigint)
returns text
language sql
as $$
  select p_prefix || lpad(p_seq::text, 4, '0');
$$;

-- Orders: add order_reference (OR-0001) and auto-generate when null.
alter table public.orders add column if not exists order_reference text;
-- Legacy orders keep a placeholder; the trigger generates OR-XXXX for new inserts.
create unique index if not exists orders_order_reference_key
  on public.orders (order_reference) where order_reference is not null;

create or replace function public.orders_set_order_reference()
returns trigger
language plpgsql
as $$
begin
  if new.order_reference is null or new.order_reference = '' then
    new.order_reference := public.ref_prefix('OR', nextval('public.or_ref_seq'));
  end if;
  return new;
end;
$$;

drop trigger if exists orders_set_order_reference_trg on public.orders;
create trigger orders_set_order_reference_trg
  before insert on public.orders
  for each row execute function public.orders_set_order_reference();

-- Quote versions: add revision_reference (RE-0001 for the first revision,
-- i.e. version_number > 1) and auto-generate when null.
alter table public.quote_versions add column if not exists revision_reference text;
create unique index if not exists quote_versions_revision_reference_key
  on public.quote_versions (revision_reference) where revision_reference is not null;

create or replace function public.quote_versions_set_revision_reference()
returns trigger
language plpgsql
as $$
begin
  -- Revision = any version after the first. Generate RE-XXXX for revisions.
  if new.version_number > 1 and (new.revision_reference is null or new.revision_reference = '') then
    new.revision_reference := public.ref_prefix('RE', nextval('public.re_ref_seq'));
  end if;
  return new;
end;
$$;

drop trigger if exists quote_versions_set_revision_reference_trg on public.quote_versions;
create trigger quote_versions_set_revision_reference_trg
  before insert on public.quote_versions
  for each row execute function public.quote_versions_set_revision_reference();

-- Quote requests: new records should get QT-0001 sequential. The API will stop
-- supplying MSW-xxxxxxxx; this trigger fills a null/empty reference with QT-XXXX.
-- Existing MSW-xxxxxxxx references are preserved (they are unique and valid).
alter table public.quote_requests add column if not exists reference text;
create or replace function public.quote_requests_set_reference()
returns trigger
language plpgsql
as $$
begin
  if new.reference is null or new.reference = '' then
    new.reference := public.ref_prefix('QT', nextval('public.qt_ref_seq'));
  end if;
  return new;
end;
$$;

drop trigger if exists quote_requests_set_reference_trg on public.quote_requests;
create trigger quote_requests_set_reference_trg
  before insert on public.quote_requests
  for each row execute function public.quote_requests_set_reference();

-- Permissions: definer-only sequences; the API runs as service_role via RPC/route.
revoke all on sequence public.qt_ref_seq from public, anon, authenticated;
revoke all on sequence public.or_ref_seq from public, anon, authenticated;
revoke all on sequence public.re_ref_seq from public, anon, authenticated;
grant usage, select on sequence public.qt_ref_seq to service_role;
grant usage, select on sequence public.or_ref_seq to service_role;
grant usage, select on sequence public.re_ref_seq to service_role;

comment on column public.quote_requests.reference is
  'Human reference: QT-0001 (sequential). Legacy MSW-xxxxxxxx values retained.';
comment on column public.orders.order_reference is
  'Human reference: OR-0001 (sequential), linked to the accepted quote QT.';
comment on column public.quote_versions.revision_reference is
  'Human revision reference: RE-0001 (sequential), set for version_number > 1.';