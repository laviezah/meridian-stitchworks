SELECT 'workflow_events' AS tbl, has_table_privilege('authenticated','public.workflow_events','select') AS auth_sel,
       has_table_privilege('authenticated','public.production_jobs','select') AS jobs_sel,
       has_table_privilege('authenticated','public.job_assignments','select') AS assign_sel
UNION ALL
SELECT 'workflow_events', has_table_privilege('authenticated','public.workflow_events','select'), false, false;