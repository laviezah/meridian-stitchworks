-- 0097: index the notification list query (RLS scopes by recipient; the route
-- orders by created_at desc and limits 100). Without it the ordered, RLS-scoped
-- select can hit the statement timeout on a populated table.
create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_profile_id, created_at desc);
