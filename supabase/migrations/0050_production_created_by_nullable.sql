-- 0050_production_created_by_nullable.sql
-- Production jobs created by the database (order-item auto-creation) have no
-- human actor; created_by must remain nullable while still recording the
-- actor when a human creates or revises a job.

alter table public.production_jobs
  alter column created_by drop not null;