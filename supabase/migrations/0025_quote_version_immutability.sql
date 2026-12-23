-- 0025_quote_version_immutability.sql
-- Quote Version Immutability (forward-only).
--
-- Rules enforced:
--   * Authorized Managers may edit DRAFT versions (RLS + trigger allow draft edits).
--   * Sending freezes a version's commercial details and line items (trigger).
--   * Accepted versions are permanently immutable (trigger).
--   * Declined / superseded / expired versions are immutable historical records (trigger).
--   * Revisions create NEW versions and supersede the prior SENT version (trigger).
--   * Line items cannot be added/modified once their version leaves draft (trigger).
--
-- DELETE is intentionally NOT blocked by triggers (referential cascade cleanup must work);
-- authenticated DELETE of non-drafts is instead denied by draft-only RLS policies below.
-- service_role / SECURITY DEFINER (postgres owner) bypass RLS and are used by the app's
-- send / accept / save paths; the UPDATE/INSERT triggers still fire for them and enforce
-- immutability, so even a direct privileged UPDATE of a sent/accepted version is rejected.

-- ---------------------------------------------------------------------------
-- 1. Freeze commercial details / status once a version leaves 'draft'.
-- ---------------------------------------------------------------------------
create or replace function public.quote_versions_freeze()
returns trigger
language plpgsql
as $$
declare
  v_commercial_cols text[];
begin
  -- immutable column set that defines a version's commercial terms + identity
  v_commercial_cols := array[
    'quote_id','version_number','created_by','subtotal','discount','shipping','tax',
    'total','pricing_currency','turnaround_text','terms','expires_at'
  ];

  if tg_op = 'UPDATE' then
    if old.status = 'accepted' then
      -- permanently immutable: nothing may change, ever
      if (new.id, new.status, new.accepted_at, new.subtotal, new.discount, new.shipping,
          new.tax, new.total, new.pricing_currency, new.turnaround_text, new.terms,
          new.expires_at, new.version_number, new.quote_id, new.created_by)
         is distinct from
         (old.id, old.status, old.accepted_at, old.subtotal, old.discount, old.shipping,
          old.tax, old.total, old.pricing_currency, old.turnaround_text, old.terms,
          old.expires_at, old.version_number, old.quote_id, old.created_by) then
        raise exception 'Quote version % is ACCEPTED and permanently immutable.', old.id
          using errcode = 'check_violation';
      end if;
      return new;
    end if;

    if old.status in ('declined','expired','superseded') then
      -- historical records: immutable
      raise exception 'Quote version % is % and is an immutable historical record.', old.id, old.status
        using errcode = 'check_violation';
    end if;

    if old.status = 'sent' then
      -- commercial details frozen; only allowed: a terminal status transition with no
      -- commercial change, or a same-status no-op
      if (new.subtotal, new.discount, new.shipping, new.tax, new.total, new.pricing_currency,
          new.turnaround_text, new.terms, new.expires_at, new.version_number, new.quote_id,
          new.created_by)
         is distinct from
         (old.subtotal, old.discount, old.shipping, old.tax, old.total, old.pricing_currency,
          old.turnaround_text, old.terms, old.expires_at, old.version_number, old.quote_id,
          old.created_by) then
        raise exception 'Quote version % is SENT: commercial details are frozen.', old.id
          using errcode = 'check_violation';
      end if;
      if new.status = old.status then
        return new; -- no-op
      end if;
      if new.status in ('accepted','declined','expired','superseded') then
        return new; -- allowed terminal transition (commercial unchanged)
      end if;
      raise exception 'Invalid status transition on SENT quote version %: % -> %. Only accepted/declined/expired/superseded are allowed.', old.id, old.status, new.status
        using errcode = 'check_violation';
    end if;

    -- old.status = 'draft': editable (including draft -> sent to send, and draft edits)
    return new;
  end if;

  return new;
end;
$$;

create trigger quote_versions_freeze_trg
  before update on public.quote_versions
  for each row execute function public.quote_versions_freeze();

-- ---------------------------------------------------------------------------
-- 2. Line items are frozen once their version leaves 'draft'.
-- ---------------------------------------------------------------------------
create or replace function public.quote_version_items_freeze()
returns trigger
language plpgsql
as $$
declare
  v_status text;
  v_ver uuid := coalesce(new.quote_version_id, old.quote_version_id);
begin
  select status into v_status from public.quote_versions where id = v_ver;
  if v_status is distinct from 'draft' then
    raise exception 'Cannot % line items on quote version % (status %): only drafts are editable.', tg_op, v_ver, v_status
      using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger quote_version_items_freeze_trg
  before insert or update on public.quote_version_items
  for each row execute function public.quote_version_items_freeze();

-- ---------------------------------------------------------------------------
-- 3. Revisions: a new draft version supersedes the prior SENT version (never ACCEPTED).
-- ---------------------------------------------------------------------------
create or replace function public.supersede_sent_on_revision()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'draft' then
    update public.quote_versions
       set status = 'superseded'
     where quote_id = new.quote_id
       and status = 'sent';
  end if;
  return null;
end;
$$;

create trigger quote_versions_supersede_trg
  after insert on public.quote_versions
  for each row execute function public.supersede_sent_on_revision();

-- ---------------------------------------------------------------------------
-- 4. RLS: authenticated writes to quote versions / items are DRAFT-ONLY.
--    (service_role and SECURITY DEFINER bypass RLS for the send/accept/save paths.)
-- ---------------------------------------------------------------------------
drop policy if exists quote_versions_update on public.quote_versions;
drop policy if exists quote_versions_update_scoped on public.quote_versions;
drop policy if exists quote_version_items_update on public.quote_version_items;
drop policy if exists quote_version_items_insert on public.quote_version_items;

-- Managers may update DRAFT versions (and only move them toward sent); sent/accepted
-- updates are denied here and additionally rejected by the freeze trigger.
create policy quote_versions_update_draft on public.quote_versions
  for update to authenticated
  using (exists (select 1 from public.quotes q
                 where q.id = quote_versions.quote_id
                   and public.quote_manageable(q.id)
                   and quote_versions.status = 'draft'))
  with check (exists (select 1 from public.quotes q
                 where q.id = quote_versions.quote_id
                   and public.quote_manageable(q.id)
                   and quote_versions.status in ('draft','sent')));

-- Managers may delete DRAFT versions only (sent/accepted/deleted-denied; cascade cleanup is service/owner).
create policy quote_versions_delete_draft on public.quote_versions
  for delete to authenticated
  using (exists (select 1 from public.quotes q
                 where q.id = quote_versions.quote_id
                   and public.quote_manageable(q.id)
                   and quote_versions.status = 'draft'));

-- Managers may insert/update/delete line items only on DRAFT versions.
create policy quote_version_items_draft on public.quote_version_items
  for all to authenticated
  using (exists (select 1 from public.quote_versions v
                 join public.quotes q on q.id = v.quote_id
                 where v.id = quote_version_items.quote_version_id
                   and v.status = 'draft'
                   and public.quote_manageable(q.id)))
  with check (exists (select 1 from public.quote_versions v
                 join public.quotes q on q.id = v.quote_id
                 where v.id = quote_version_items.quote_version_id
                   and v.status = 'draft'
                   and public.quote_manageable(q.id)));

revoke insert, update, delete on public.quote_versions from anon;
revoke insert, update, delete on public.quote_version_items from anon;