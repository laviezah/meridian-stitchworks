-- 0040_fix_reference_format.sql
-- Fix the reference format to include the dash: QT-0485, OR-0001, RE-0001.
-- The 0037 ref_prefix concatenated 'QT' + lpad(...) without a separator; the
-- backfilled data already uses the dash. Recreate the three trigger functions
-- with dashed prefixes so new records match the existing scheme. Forward-only.

create or replace function public.ref_prefix(p_prefix text, p_seq bigint)
returns text
language sql
as $$
  select p_prefix || '-' || lpad(p_seq::text, 4, '0');
$$;

-- Quote requests: QT-0001 sequential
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

-- Orders: OR-0001 sequential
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

-- Quote versions: RE-0001 sequential for revisions (version_number > 1)
create or replace function public.quote_versions_set_revision_reference()
returns trigger
language plpgsql
as $$
begin
  if new.version_number > 1 and (new.revision_reference is null or new.revision_reference = '') then
    new.revision_reference := public.ref_prefix('RE', nextval('public.re_ref_seq'));
  end if;
  return new;
end;
$$;