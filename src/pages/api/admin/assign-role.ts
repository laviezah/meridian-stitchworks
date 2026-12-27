import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, hasRole } from '../../../lib/auth/session';

export const prerender = false;

const ROLES = ['admin', 'manager', 'leader', 'support', 'production', 'senior_sales'] as const;

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);

  if (!ctx.user || !hasRole(ctx, 'admin')) {
    return new Response(JSON.stringify({ error: 'Forbidden.' }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    });
  }

  const body = await request.json().catch(() => null);
  const profileId = body?.profileId;
  const roleKey = body?.roleKey;
  const revoke = Boolean(body?.revoke);

  if (typeof profileId !== 'string' || !profileId) {
    return new Response(JSON.stringify({ error: 'profileId is required.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (!ROLES.includes(roleKey)) {
    return new Response(JSON.stringify({ error: 'Invalid role.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (revoke) {
    const { error } = await supabase
      .from('user_role_assignments')
      .update({ revoked_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .eq('revoked_at', null)
      .eq('role_id', (await supabase.from('system_roles').select('id').eq('key', roleKey).single()).data?.id);
    if (error) {
      return new Response(JSON.stringify({ error: 'Could not revoke role.' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  }

  const { data: role } = await supabase.from('system_roles').select('id').eq('key', roleKey).single();
  if (!role) {
    return new Response(JSON.stringify({ error: 'Role not found.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Reactivate a previously revoked assignment (update revoked_at to null) when
  // one exists; otherwise insert a new active one. The partial unique index on
  // (profile_id, role_id) where revoked_at is null prevents duplicate active rows.
  const { data: existing } = await supabase
    .from('user_role_assignments')
    .select('id')
    .eq('profile_id', profileId)
    .eq('role_id', role.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('user_role_assignments')
      .update({ revoked_at: null })
      .eq('id', existing.id);
    if (error) {
      return new Response(JSON.stringify({ error: 'Could not activate role.' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true, reactivated: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  const { error } = await supabase.from('user_role_assignments').insert({
    profile_id: profileId,
    role_id: role.id,
    granted_by: ctx.user.id,
  });
  if (error) {
    return new Response(JSON.stringify({ error: 'Could not assign role.' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ ok: true }), { status: 201, headers: { 'content-type': 'application/json' } });
};
