import type { APIRoute } from 'astro';
import { createAdminClient, createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, hasRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const PAGE_SIZE = 500;
const STAFF_ROLE_KEYS = ['admin', 'manager', 'leader', 'production', 'support', 'senior_sales'] as const;

type StaffRow = { id: string; profile_id: string; display_name: string; status: string };
type ProfileRow = { id: string; full_name: string | null; email: string | null; identity_kind: string };
type RoleRow = {
  id: string;
  profile_id: string;
  granted_at: string;
  system_roles: { key: string; label: string } | { key: string; label: string }[];
};

async function allRows<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; from < 10000; from += PAGE_SIZE) {
    const { data, error } = await load(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
  throw new Error('Staff directory result exceeded the safety limit. Narrow the search and retry.');
}

export const GET: APIRoute = async ({ cookies, request }) => {
  const session = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(session);
  if (!ctx.user || !hasRole(ctx, 'admin')) return json(403, { error: 'Admin access required.' });

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const status = url.searchParams.get('status') ?? 'all';
  const roleFilter = url.searchParams.get('role') ?? 'all';
  const needsReviewOnly = url.searchParams.get('needs_review') === 'true';
  const page = Math.max(1, Math.min(10000, Number(url.searchParams.get('page') ?? 1) || 1));
  const pageSize = Math.max(10, Math.min(100, Number(url.searchParams.get('page_size') ?? 50) || 50));

  if (!['all', 'active', 'inactive', 'missing'].includes(status)) return json(400, { error: 'Invalid staff status filter.' });
  if (roleFilter !== 'all' && !STAFF_ROLE_KEYS.includes(roleFilter as (typeof STAFF_ROLE_KEYS)[number])) {
    return json(400, { error: 'Invalid primary-role filter.' });
  }

  const admin = createAdminClient();
  try {
    const [staffRows, roleRows, staffIdentityRows] = await Promise.all([
      allRows<StaffRow>((from, to) => admin.from('staff_profiles')
        .select('id,profile_id,display_name,status')
        .order('display_name', { ascending: true })
        .range(from, to)),
      allRows<RoleRow>((from, to) => admin.from('user_role_assignments')
        .select('id,profile_id,granted_at,system_roles!inner(key,label)')
        .is('revoked_at', null)
        .order('granted_at', { ascending: false })
        .range(from, to)),
      allRows<ProfileRow>((from, to) => admin.from('profiles')
        .select('id,full_name,email,identity_kind')
        .eq('identity_kind', 'staff')
        .order('email', { ascending: true })
        .range(from, to)),
    ]);

    const profileIds = [...new Set([
      ...staffRows.map((row) => row.profile_id),
      ...roleRows.map((row) => row.profile_id),
      ...staffIdentityRows.map((row) => row.id),
    ])];
    const profiles: ProfileRow[] = [...staffIdentityRows];
    for (let index = 0; index < profileIds.length; index += 300) {
      const chunk = profileIds.slice(index, index + 300);
      const { data, error } = await admin.from('profiles')
        .select('id,full_name,email,identity_kind')
        .in('id', chunk);
      if (error) throw new Error(error.message);
      profiles.push(...(data ?? []) as ProfileRow[]);
    }

    const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
    const staffMap = new Map(staffRows.map((row) => [row.profile_id, row]));
    const rolesByProfile = new Map<string, Array<{ id: string; key: string; label: string; granted_at: string }>>();
    for (const row of roleRows) {
      const role = Array.isArray(row.system_roles) ? row.system_roles[0] : row.system_roles;
      if (!role) continue;
      const list = rolesByProfile.get(row.profile_id) ?? [];
      list.push({ id: row.id, key: role.key, label: role.label, granted_at: row.granted_at });
      rolesByProfile.set(row.profile_id, list);
    }

    const staff = profileIds.map((profileId) => {
      const profile = profileMap.get(profileId);
      const staffProfile = staffMap.get(profileId);
      const activeRoles = rolesByProfile.get(profileId) ?? [];
      const identityMismatch = activeRoles.length > 0 && profile?.identity_kind !== 'staff';
      const missingStaffProfile = !staffProfile;
      const hasMultipleActiveRoles = activeRoles.length > 1;
      return {
        profile_id: profileId,
        display_name: staffProfile?.display_name ?? profile?.full_name ?? 'Unnamed staff identity',
        email: profile?.email ?? null,
        identity_kind: profile?.identity_kind ?? 'missing',
        staff_profile_id: staffProfile?.id ?? null,
        staff_status: staffProfile?.status ?? 'missing',
        active_roles: activeRoles,
        active_role_count: activeRoles.length,
        has_multiple_active_roles: hasMultipleActiveRoles,
        identity_mismatch: identityMismatch,
        missing_staff_profile: missingStaffProfile,
        needs_review: hasMultipleActiveRoles || identityMismatch || missingStaffProfile || activeRoles.length === 0,
      };
    }).filter((row) => {
      if (status === 'active' && row.staff_status !== 'active') return false;
      if (status === 'inactive' && row.staff_status !== 'inactive') return false;
      if (status === 'missing' && row.staff_status !== 'missing') return false;
      if (roleFilter !== 'all' && !row.active_roles.some((role) => role.key === roleFilter)) return false;
      if (needsReviewOnly && !row.needs_review) return false;
      if (q && ![row.display_name, row.email, row.profile_id, row.active_roles.map((r) => r.label).join(' ')]
        .filter(Boolean).join(' ').toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => a.display_name.localeCompare(b.display_name));

    const total = staff.length;
    const offset = (page - 1) * pageSize;
    return json(200, {
      staff: staff.slice(offset, offset + pageSize),
      meta: {
        total,
        page,
        page_size: pageSize,
        page_count: Math.ceil(total / pageSize),
        needs_review: staff.filter((row) => row.needs_review).length,
        multiple_roles: staff.filter((row) => row.has_multiple_active_roles).length,
        identity_mismatch: staff.filter((row) => row.identity_mismatch).length,
        missing_staff_profile: staff.filter((row) => row.missing_staff_profile).length,
      },
    });
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : 'Could not load the staff directory.' });
  }
};
