SELECT conname, pg_get_constraintdef(oid) AS def
FROM pg_constraint
WHERE conrelid = 'public.job_submission_versions'::regclass AND contype = 'c';