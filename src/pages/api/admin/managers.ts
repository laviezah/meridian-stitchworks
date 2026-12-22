import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, hasRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !hasRole(ctx, 'admin')) return json(403, { error: 'Forbidden.' });
  try {
    const { data: managerRole } = await supabase.from('system_roles').select('id').eq('key', 'manager').single();
    if (!managerRole) return json(500, { error: 'Manager role not found.' });
    const { data: rows, error } = await supabase
      .from('user_role_assignments')
      .select('profile_id')
      .eq('role_id', managerRole.id)
      .is('revoked_at', null);
    if (error) return json(500, { error: 'Could not load managers.' });
    const ids = (rows ?? []).map((r: any) => r.profile_id);
    const { data: profs } = ids.length
      ? await supabase.from('profiles').select('id, full_name').in('id', ids)
      : { data: [] };
    const managers = (profs ?? []).map((p: any) => ({ profile_id: p.id, name: p.full_name ?? null }));
    return json(200, { managers });
  } catch {
    return json(500, { error: 'Could not load managers.' });
  }
};
