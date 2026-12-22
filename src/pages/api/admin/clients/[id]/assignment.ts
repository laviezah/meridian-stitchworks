import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../../../lib/supabase/server';
import { getSession, hasRole } from '../../../../../lib/auth/session';
import { listAssignments } from '../../../../../lib/admin/assignments';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AdminCtx = { supabase: ReturnType<typeof createSupabaseServerClient>; user: { id: string } };

async function requireAdmin(request: Request, cookies: any): Promise<AdminCtx & { denied: Response | null }> {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !hasRole(ctx, 'admin')) {
    return { supabase, user: null as unknown as { id: string }, denied: json(403, { error: 'Forbidden.' }) };
  }
  return { supabase, user: ctx.user, denied: null };
}

async function audit(actorProfileId: string, action: string, entityId: string, metadata: unknown) {
  const admin = createAdminClient();
  await admin.from('activity_events').insert({
    actor_profile_id: actorProfileId,
    action,
    entity_type: 'manager_client_assignment',
    entity_id: entityId,
    metadata: metadata ?? {},
  });
}

// GET /api/admin/clients/[id]/assignment/ — list assignments for an account.
export const GET: APIRoute = async ({ params, request, cookies }) => {
  const { supabase, denied } = await requireAdmin(request, cookies);
  if (denied) return denied;
  const accountId = params.id;
  if (!accountId || !UUID.test(accountId)) return json(400, { error: 'Invalid account id.' });
  try {
    const assignments = await listAssignments(supabase, accountId);
    return json(200, { assignments });
  } catch {
    return json(500, { error: 'Could not load assignments.' });
  }
};

// POST /api/admin/clients/[id]/assignment/ — assign a manager (primary|cover).
export const POST: APIRoute = async ({ params, request, cookies }) => {
  const { supabase, user, denied } = await requireAdmin(request, cookies);
  if (denied) return denied;
  const accountId = params.id;
  if (!accountId || !UUID.test(accountId)) return json(400, { error: 'Invalid account id.' });
  const body = await request.json().catch(() => null);
  const managerProfileId = body?.managerProfileId;
  const assignmentType = body?.assignmentType === 'cover' ? 'cover' : 'primary';
  if (typeof managerProfileId !== 'string' || !UUID.test(managerProfileId)) {
    return json(400, { error: 'managerProfileId is required.' });
  }

  const { data: managerRole } = await supabase.from('system_roles').select('id').eq('key', 'manager').single();
  if (!managerRole) return json(500, { error: 'Manager role not found.' });
  const { data: activeMgr } = await supabase
    .from('user_role_assignments')
    .select('profile_id')
    .eq('profile_id', managerProfileId)
    .eq('role_id', managerRole.id)
    .is('revoked_at', null)
    .maybeSingle();
  if (!activeMgr) return json(400, { error: 'Target user does not hold an active manager role.' });

  const { data: acc } = await supabase.from('customer_accounts').select('id').eq('id', accountId).maybeSingle();
  if (!acc) return json(404, { error: 'Account not found.' });

  if (assignmentType === 'primary') {
    const { data: existingPrimary } = await supabase
      .from('manager_client_assignments')
      .select('id')
      .eq('account_id', accountId)
      .eq('assignment_type', 'primary')
      .eq('status', 'active')
      .is('ended_at', null)
      .maybeSingle();
    if (existingPrimary) return json(409, { error: 'A primary manager is already assigned. End or change it first.' });
  }

  const { data: inserted, error } = await supabase
    .from('manager_client_assignments')
    .insert({
      manager_profile_id: managerProfileId,
      account_id: accountId,
      assignment_type: assignmentType,
      assigned_by: user.id,
      status: 'active',
      ended_at: null,
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') return json(409, { error: 'A primary manager is already assigned.' });
    return json(500, { error: 'Could not assign the manager.' });
  }

  await audit(user.id, 'manager_client_assignment.create', inserted.id, {
    account_id: accountId,
    manager_profile_id: managerProfileId,
    assignment_type: assignmentType,
  });
  return json(201, { ok: true, assignmentId: inserted.id });
};

// PATCH /api/admin/clients/[id]/assignment/ — end or change an assignment.
export const PATCH: APIRoute = async ({ params, request, cookies }) => {
  const { supabase, user, denied } = await requireAdmin(request, cookies);
  if (denied) return denied;
  const accountId = params.id;
  if (!accountId || !UUID.test(accountId)) return json(400, { error: 'Invalid account id.' });
  const body = await request.json().catch(() => null);
  const assignmentId = body?.assignmentId;
  const action = body?.action;
  if (typeof assignmentId !== 'string' || !UUID.test(assignmentId)) {
    return json(400, { error: 'assignmentId is required.' });
  }

  const { data: asg } = await supabase
    .from('manager_client_assignments')
    .select('id, account_id, assignment_type, status')
    .eq('id', assignmentId)
    .maybeSingle();
  if (!asg) return json(404, { error: 'Assignment not found.' });
  if (asg.account_id !== accountId) return json(400, { error: 'Assignment does not belong to this account.' });
  if (asg.status !== 'active') return json(409, { error: 'Assignment is not active.' });

  if (action === 'end') {
    const reason = typeof body?.reason === 'string' ? body.reason.slice(0, 500) : null;
    const { data: updated, error } = await supabase
      .from('manager_client_assignments')
      .update({ status: 'ended', ended_at: new Date().toISOString(), reason })
      .eq('id', assignmentId)
      .eq('status', 'active')
      .select('id');
    if (error) return json(500, { error: 'Could not end the assignment.' });
    if (!updated || updated.length === 0) return json(409, { error: 'Assignment changed; reload and retry.' });
    await audit(user.id, 'manager_client_assignment.end', assignmentId, { account_id: accountId, reason });
    return json(200, { ok: true, ended: true });
  }

  if (action === 'changeType') {
    const newType = body?.assignmentType === 'cover' ? 'cover' : body?.assignmentType === 'primary' ? 'primary' : null;
    if (!newType) return json(400, { error: 'assignmentType must be "primary" or "cover".' });
    if (newType === 'primary' && asg.assignment_type !== 'primary') {
      const { data: otherPrimary } = await supabase
        .from('manager_client_assignments')
        .select('id')
        .eq('account_id', accountId)
        .eq('assignment_type', 'primary')
        .eq('status', 'active')
        .is('ended_at', null)
        .neq('id', assignmentId)
        .maybeSingle();
      if (otherPrimary) return json(409, { error: 'Another active primary manager exists.' });
    }
    const { data: updated, error } = await supabase
      .from('manager_client_assignments')
      .update({ assignment_type: newType })
      .eq('id', assignmentId)
      .eq('status', 'active')
      .select('id');
    if (error) return json(500, { error: 'Could not change the assignment.' });
    if (!updated || updated.length === 0) return json(409, { error: 'Assignment changed; reload and retry.' });
    await audit(user.id, 'manager_client_assignment.change_type', assignmentId, {
      account_id: accountId,
      from: asg.assignment_type,
      to: newType,
    });
    return json(200, { ok: true, assignmentType: newType });
  }

  return json(400, { error: 'action must be "end" or "changeType".' });
};
