-- ============================================================
-- Meridian Stitchworks — fix RLS recursion in role helpers (Phase 1.1)
-- has_role / is_admin / managed_account_ids were SECURITY INVOKER, so a policy
-- that called them re-entered RLS on the same tables (policy -> helper -> policy
-- ... -> "stack depth limit exceeded"). They read trusted server records and
-- must run as definer so they bypass RLS and cannot recurse.
-- ============================================================

create or replace function public.has_role(role_key text)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_role_assignments ura
    join public.system_roles sr on sr.id = ura.role_id
    where ura.profile_id = auth.uid()
      and ura.revoked_at is null
      and sr.key = role_key
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select public.has_role('admin');
$$;

create or replace function public.managed_account_ids()
returns setof uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select mca.account_id
  from public.manager_client_assignments mca
  where mca.manager_profile_id = auth.uid()
    and mca.status = 'active';
$$;

revoke all on function public.has_role(text) from public;
revoke all on function public.is_admin() from public;
revoke all on function public.managed_account_ids() from public;
grant execute on function public.has_role(text) to authenticated, anon;
grant execute on function public.is_admin() to authenticated, anon;
grant execute on function public.managed_account_ids() to authenticated, anon;
