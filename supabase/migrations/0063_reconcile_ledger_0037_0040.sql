-- 0063_reconcile_ledger_0037_0040.sql
-- The live migration ledger is missing 0037-0040 even though their objects exist.
-- Verified present in this database: ref_prefix, orders_set_order_reference,
-- quote_versions_set_revision_reference, quote_requests_set_reference,
-- accept_quote, quote_requests_automate, quote_workflow_status, workflow_events,
-- and the triggers orders_set_order_reference_trg,
-- quote_versions_set_revision_reference_trg, quote_requests_set_reference_trg,
-- quote_requests_automate_trg.
--
-- Record the ledger entries without re-running the object DDL (the objects are
-- already applied). This is a forward-only ledger reconciliation, not a re-run.
insert into supabase_migrations.schema_migrations (version, name, statements)
values
  ('0037_sequential_references.sql', '0037_sequential_references.sql', null),
  ('0038_accept_quote_order_reference_and_notification.sql', '0038_accept_quote_order_reference_and_notification.sql', null),
  ('0039_workflow_automation.sql', '0039_workflow_automation.sql', null),
  ('0040_fix_reference_format.sql', '0040_fix_reference_format.sql', null)
on conflict (version) do nothing;