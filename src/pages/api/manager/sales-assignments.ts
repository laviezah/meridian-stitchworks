import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }

  const body = await request.json().catch(() => null);
  const accountId = body?.account_id;
  const staffProfileId = body?.staff_profile_id;
  const assignmentType = body?.assignment_type ?? 'primary';
  const reason = body?.reason ?? null;

  if (typeof accountId !== 'string' || !accountId) return json(400, { error: 'account_id is required.' });
  if (typeof staffProfileId !== 'string' || !staffProfileId) {
    return json(400, { error: 'staff_profile_id is required.' });
  }
  if (!['primary', 'temporary_cover'].includes(assignmentType)) {
    return json(400, { error: 'Invalid assignment_type.' });
  }

  const { data, error } = await supabase.rpc('senior_sales_assign_account', {
    p_account_id: accountId,
    p_staff_profile_id: staffProfileId,
    p_assignment_type: assignmentType,
    p_reason: reason,
  });

  if (error) {
    const conflict = /active cover already exists|already exists|already assigned/i.test(error.message);
    return json(conflict ? 409 : 403, { error: error.message });
  }
  return json(201, { ok: true, result: data });
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }

  const body = await request.json().catch(() => null);
  const assignmentId = body?.assignment_id;
  const reason = body?.reason ?? null;

  if (typeof assignmentId !== 'string' || !assignmentId) {
    return json(400, { error: 'assignment_id is required.' });
  }

  const { data, error } = await supabase.rpc('senior_sales_release_assignment', {
    p_assignment_id: assignmentId,
    p_reason: reason,
  });

  if (error) {
    const conflict = /active cover already exists|already exists|already assigned/i.test(error.message);
    return json(conflict ? 409 : 403, { error: error.message });
  }
  return json(200, { ok: true, result: data });
};