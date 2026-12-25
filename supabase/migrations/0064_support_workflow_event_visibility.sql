-- 0064_support_workflow_event_visibility.sql
-- The support queue must include jobs the same support user acted on through
-- job.published/job.delivered workflow events. The existing
-- workflow_events_select_scoped policy covers jobs assigned to the caller and
-- orders in their managed accounts, but NOT the caller's own action history.
-- Without this, the support's publish/deliver events are invisible under RLS
-- and the scoped queue returns zero for the support's acted-on jobs.
--
-- This adds a SEPARATE, narrowly scoped policy: a user may select only the
-- workflow events where they are the actor (actor_profile_id = auth.uid()).
-- It does not expose other users' events, does not use an admin client, and
-- does not weaken the existing scoped policy.
drop policy if exists workflow_events_select_support_own on public.workflow_events;

create policy workflow_events_select_support_own on public.workflow_events
  for select to authenticated
  using (actor_profile_id = auth.uid());