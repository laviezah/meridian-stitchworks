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

  if (typeof profileId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId)) {
    return new Response(JSON.stringify({ error: 'A valid profileId is required.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (profileId === ctx.user.id) {
    return new Response(JSON.stringify({ error: 'You cannot change your own primary role. Ask another Admin to make this change.' }), {
      status: 409,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (!ROLES.includes(roleKey)) {
    return new Response(JSON.stringify({ error: 'Invalid role.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const { data: role, error: roleLookupError } = await supabase
    .from('system_roles')
    .select('id')
    .eq('key', roleKey)
    .single();
  if (roleLookupError || !role) {
    return new Response(JSON.stringify({ error: 'Role not found.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (revoke) {
    const { data: revokedRows, error } = await supabase
      .from('user_role_assignments')
      .update({ revoked_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .eq('role_id', role.id)
      .is('revoked_at', null)
      .select('id');
    if (error) {
      return new Response(JSON.stringify({ error: 'Could not revoke role.' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (!revokedRows?.length) {
      return new Response(JSON.stringify({ error: 'No active assignment for that role was found.' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  }

  // Reactivate a previously revoked assignment (update revoked_at to null) when
  // one exists; otherwise insert a new active one. The partial unique index on
  // (profile_id, role_id) where revoked_at is null prevents duplicate active rows.
  const { data: existing } = await supabase
    .from('user_role_assignments')
    .select('id, revoked_at')
    .eq('profile_id', profileId)
    .eq('role_id', role.id)
    .maybeSingle();

  if (existing && existing.revoked_at === null) {
    return new Response(JSON.stringify({ ok: true, alreadyActive: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (existing) {
    const { error } = await supabase
      .from('user_role_assignments')
      .update({ revoked_at: null })
      .eq('id', existing.id);
    if (error) {
      const conflict = error.code === '23505' || error.code === '23514';
      return new Response(JSON.stringify({
        error: conflict
          ? (error.code === '23505'
              ? 'This identity already has another active primary role. Revoke it before assigning a different role.'
              : 'This customer identity already belongs to a customer account. Use a separate staff login.')
          : 'Could not activate role.',
      }), {
        status: conflict ? 409 : 500,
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
    const conflict = error.code === '23505' || error.code === '23514';
    return new Response(JSON.stringify({
      error: conflict
        ? (error.code === '23505'
            ? 'This identity already has an active primary role. Revoke it before assigning a different role.'
            : 'This customer identity already belongs to a customer account. Use a separate staff login.')
        : 'Could not assign role.',
    }), {
      status: conflict ? 409 : 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ ok: true }), { status: 201, headers: { 'content-type': 'application/json' } });
};
