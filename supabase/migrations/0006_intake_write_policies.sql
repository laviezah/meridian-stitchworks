-- ============================================================
-- Meridian Stitchworks — write policies for quote intake (Phase 2)
-- Enables the authenticated customer to persist a quote request and
-- its items through RLS (no client-supplied identity/account).
-- ============================================================

-- Quote request items: an account member can add items to their own request.
create policy quote_request_items_insert_account_member on public.quote_request_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.quote_requests qr
      where qr.id = quote_request_items.quote_request_id
        and qr.account_id in (
          select account_id from public.customer_account_memberships where profile_id = auth.uid()
        )
    )
  );

-- Customers can attach their own uploaded files to a request (re-parent).
create policy stored_files_update_uploader on public.stored_files
  for update to authenticated
  using (uploaded_by = auth.uid())
  with check (uploaded_by = auth.uid());

-- Customer-visible messages: the account member (and managers) can post.
create policy customer_messages_insert_account_member on public.customer_messages
  for insert to authenticated
  with check (
    sender_profile_id = auth.uid()
    and exists (
      select 1 from public.quote_requests qr
      where qr.id = customer_messages.quote_request_id
        and (
          qr.account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
          or qr.account_id in (select managed_account_ids())
          or public.is_admin()
        )
    )
  );
