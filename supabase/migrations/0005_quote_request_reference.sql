-- ============================================================
-- Meridian Stitchworks — quote request reference (Phase 2)
-- Human-readable, unique reference for quote requests so a request
-- can be tracked from which quote/order it became.
-- ============================================================

alter table public.quote_requests add column if not exists reference text;

create unique index if not exists quote_requests_reference_key
  on public.quote_requests (reference)
  where reference is not null;
