import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { AstroCookies } from 'astro';

export type AppRole = 'admin' | 'manager' | 'leader' | 'production' | 'support' | 'senior_sales' | 'customer';

export type SessionContext = {
  user: User | null;
  roles: AppRole[];
  isStaff: boolean;
  isCustomer: boolean;
};

/**
 * Reads the session and role assignments for the current request.
 * Returns a normalized context; never trusts browser-supplied identity.
 */
export async function getSession(
  supabase: SupabaseClient,
): Promise<SessionContext> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, roles: [], isStaff: false, isCustomer: false };
  }

  // Roles come only from trusted server records (user_role_assignments).
  const { data: assignments, error } = await supabase
    .from('user_role_assignments')
    .select('system_roles(key)')
    .eq('profile_id', user.id)
    .is('revoked_at', null);

  if (error) {
    // Fail closed: no roles on error.
    return { user, roles: [], isStaff: false, isCustomer: false };
  }

  const roles = (assignments ?? [])
    .map((a: { system_roles: { key: string } | { key: string }[] }) =>
      Array.isArray(a.system_roles) ? a.system_roles[0]?.key : a.system_roles?.key,
    )
    .filter((k): k is AppRole =>
      k === 'admin' || k === 'manager' || k === 'leader' || k === 'support' || k === 'production' || k === 'senior_sales',
    );

  const hasCustomerMembership = await customerMembership(supabase, user.id);
  const finalRoles: AppRole[] = hasCustomerMembership && roles.length === 0 ? ['customer'] : roles;

  return {
    user,
    roles: finalRoles,
    isStaff: roles.length > 0,
    isCustomer: hasCustomerMembership,
  };
}

async function customerMembership(supabase: SupabaseClient, profileId: string) {
  const { data } = await supabase
    .from('customer_account_memberships')
    .select('id')
    .eq('profile_id', profileId)
    .limit(1)
    .maybeSingle();
  return Boolean(data);
}

export function hasRole(ctx: SessionContext, role: AppRole): boolean {
  return ctx.roles.includes(role);
}

export function requireRole(ctx: SessionContext, ...roles: AppRole[]): boolean {
  return roles.some((r) => ctx.roles.includes(r));
}

/** Login redirect with a safe return path (relative, no open redirect). */
export function loginRedirect(returnTo?: string | null): string {
  const safe = returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
    ? returnTo
    : '/portal/';
  return `/login/?next=${encodeURIComponent(safe)}`;
}
