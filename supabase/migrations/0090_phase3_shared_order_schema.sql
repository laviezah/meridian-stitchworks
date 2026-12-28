-- Meridian Stitchworks — Phase 3: shared Order architecture, schema increment
--
-- Makes Order creation extensible to Quote First, Direct and Repeat without
-- changing existing quote-origin behavior:
--   * orders.origin distinguishes quote / direct / repeat.
--   * quote references become nullable for Direct/Repeat, while quote-origin
--     Orders still require them (CHECK).
--   * parent_order_id preserves repeat/replacement lineage.
--   * order_items.quote_version_item_id becomes nullable for Direct/Repeat lines.
--
-- Existing quote-origin rows keep their quote references and values. This is
-- additive and does not wire enforcement or replace accept_quote yet.

alter table public.orders
  add column if not exists origin text not null default 'quote';

alter table public.orders
  add constraint orders_origin_check
  check (origin in ('quote', 'direct', 'repeat')) not valid;

alter table public.orders
  alter column quote_id drop not null;

alter table public.orders
  alter column quote_version_id drop not null;

alter table public.orders
  add constraint orders_quote_fk_for_quote_origin
  check (origin <> 'quote' or (quote_id is not null and quote_version_id is not null)) not valid;

alter table public.orders
  add column if not exists parent_order_id uuid references public.orders(id);

alter table public.order_items
  alter column quote_version_item_id drop not null;
