SELECT tablename, policyname, qual
FROM pg_policies
WHERE schemaname='public' AND tablename IN ('job_assignments','job_submission_versions')
ORDER BY tablename, policyname;