-- 0019: add quote_versions.updated_at (needed by save_quote_draft) + keep it current.
--
-- Forward-only. Test/dev database only. 0018's save_quote_draft writes
-- updated_at on the version; the column did not exist, so draft saves failed
-- with "column updated_at does not exist". This adds the column and a trigger
-- (consistent with quote_requests) so any update maintains it.

alter table public.quote_versions
  add column if not exists updated_at timestamptz;

drop trigger if exists quote_versions_set_updated_at on public.quote_versions;
create trigger quote_versions_set_updated_at
  before update on public.quote_versions
  for each row execute function public.set_updated_at();