SELECT table_name || ': ' || string_agg(column_name, ', ') AS notnull_cols
FROM information_schema.columns
WHERE table_schema = 'public' AND is_nullable = 'NO' AND table_name IN ('orders','quotes','quote_versions','quote_version_items','order_items','workflow_events','job_assignments')
GROUP BY table_name ORDER BY table_name;