-- job_assigned_to_me definition
SELECT p.proname, p.prosecdef, p.proconfig, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p WHERE p.proname='job_assigned_to_me' AND p.pronamespace='public'::regnamespace;
SELECT pg_get_functiondef(p.oid) AS def
FROM pg_proc p WHERE p.proname='job_assigned_to_me' AND p.pronamespace='public'::regnamespace;

-- Leftover debris: 9 customer_accounts named 'Test Account' and their children
SELECT 'customer_accounts' AS tbl, id, name FROM public.customer_accounts WHERE name='Test Account' ORDER BY id;
SELECT 'quote_requests' AS tbl, id, account_id, submitted_by_profile_id, category, status, reference
  FROM public.quote_requests WHERE account_id IN (SELECT id FROM public.customer_accounts WHERE name='Test Account') ORDER BY id;
SELECT 'quotes' AS tbl, id, quote_request_id, created_by
  FROM public.quotes WHERE quote_request_id IN (SELECT id FROM public.quote_requests WHERE account_id IN (SELECT id FROM public.customer_accounts WHERE name='Test Account')) ORDER BY id;
SELECT 'orders' AS tbl, id, account_id, quote_version_id, status
  FROM public.orders WHERE account_id IN (SELECT id FROM public.customer_accounts WHERE name='Test Account') ORDER BY id;
SELECT 'order_items' AS tbl, id, order_id, quote_version_item_id
  FROM public.order_items WHERE order_id IN (SELECT id FROM public.orders WHERE account_id IN (SELECT id FROM public.customer_accounts WHERE name='Test Account')) ORDER BY id;
SELECT 'quote_version_items' AS tbl, id, quote_version_id, line_number
  FROM public.quote_version_items WHERE quote_version_id IN (SELECT id FROM public.quote_versions WHERE id IN (SELECT quote_version_id FROM public.orders WHERE account_id IN (SELECT id FROM public.customer_accounts WHERE name='Test Account'))) ORDER BY id;