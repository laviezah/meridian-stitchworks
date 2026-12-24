import type { SupabaseClient } from '@supabase/supabase-js';
import type { SessionContext, AppRole } from './auth/session';

export type FileRow = {
  id: string;
  bucket: string;
  object_path: string;
  purpose: string;
  parent_type: string | null;
  parent_id: string | null;
  visibility: 'customer' | 'staff' | 'partner' | 'admin_only';
};

type AdminClient = SupabaseClient<any, 'public', any>;

/**
 * Resolve a stored file's parent to (accountId, jobId?) so access can be scoped.
 * Returns null when the parent cannot be resolved.
 */
async function resolveParent(admin: AdminClient, file: FileRow) {
  if (!file.parent_type || !file.parent_id) return { accountId: null as string | null, jobId: null as string | null };

  switch (file.parent_type) {
    case 'quote_request': {
      const { data } = await admin.from('quote_requests').select('account_id').eq('id', file.parent_id).single();
      return { accountId: data?.account_id ?? null, jobId: null };
    }
    case 'quote_version': {
      const { data: qv } = await admin.from('quote_versions').select('quote_id').eq('id', file.parent_id).single();
      if (!qv) return { accountId: null, jobId: null };
      const { data: q } = await admin.from('quotes').select('quote_request_id').eq('id', qv.quote_id).single();
      const { data: qr } = await admin.from('quote_requests').select('account_id').eq('id', q?.quote_request_id ?? '').single();
      return { accountId: qr?.account_id ?? null, jobId: null };
    }
    case 'order': {
      const { data } = await admin.from('orders').select('account_id').eq('id', file.parent_id).single();
      return { accountId: data?.account_id ?? null, jobId: null };
    }
    case 'job': {
      const { data: job } = await admin.from('production_jobs').select('id, order_item_id').eq('id', file.parent_id).single();
      if (!job) return { accountId: null, jobId: null };
      const { data: oi } = await admin.from('order_items').select('order_id').eq('id', job.order_item_id).single();
      const { data: order } = await admin.from('orders').select('account_id').eq('id', oi?.order_id ?? '').single();
      return { accountId: order?.account_id ?? null, jobId: job.id };
    }
    case 'job_submission': {
      const { data: sub } = await admin.from('job_submission_versions').select('job_id').eq('id', file.parent_id).single();
      if (!sub) return { accountId: null, jobId: null };
      const { data: job } = await admin.from('production_jobs').select('id, order_item_id').eq('id', sub.job_id).single();
      if (!job) return { accountId: null, jobId: null };
      const { data: oi } = await admin.from('order_items').select('order_id').eq('id', job.order_item_id).single();
      const { data: order } = await admin.from('orders').select('account_id').eq('id', oi?.order_id ?? '').single();
      return { accountId: order?.account_id ?? null, jobId: job.id };
    }
    case 'partner_order': {
      const { data: po } = await admin.from('partner_orders').select('order_item_id').eq('id', file.parent_id).single();
      const { data: oi } = await admin.from('order_items').select('order_id').eq('id', po?.order_item_id ?? '').single();
      const { data: order } = await admin.from('orders').select('account_id').eq('id', oi?.order_id ?? '').single();
      return { accountId: order?.account_id ?? null, jobId: null };
    }
    default:
      return { accountId: null, jobId: null };
  }
}

async function customerAccounts(admin: AdminClient, profileId: string) {
  const { data } = await admin
    .from('customer_account_memberships')
    .select('account_id')
    .eq('profile_id', profileId);
  return new Set((data ?? []).map((r: { account_id: string }) => r.account_id));
}

async function managedAccounts(admin: AdminClient, profileId: string) {
  const { data } = await admin
    .from('manager_client_assignments')
    .select('account_id')
    .eq('manager_profile_id', profileId)
    .eq('status', 'active');
  return new Set((data ?? []).map((r: { account_id: string }) => r.account_id));
}

async function hasJob(admin: AdminClient, profileId: string, jobId: string) {
  const { data: sp } = await admin.from('staff_profiles').select('id').eq('profile_id', profileId).single();
  if (!sp) return false;
  const { data } = await admin
    .from('job_assignments')
    .select('id')
    .eq('staff_profile_id', sp.id)
    .eq('job_id', jobId)
    .is('unassigned_at', null)
    .maybeSingle();
  return Boolean(data);
}

/**
 * Decide whether the given session may access the file, and if so return a
 * short-lived signed URL. Deny by default.
 */
export async function authorizeAndSign(
  admin: AdminClient,
  fileId: string,
  ctx: SessionContext,
  opts: { expiresIn?: number } = {},
): Promise<{ signedUrl: string; expiresIn: number } | { error: string; status: number }> {
  const expiresIn = opts.expiresIn ?? 60;

  const { data: file } = await admin.from('stored_files').select('*').eq('id', fileId).single();
  if (!file) return { error: 'Not found', status: 404 };
  const fileRow = file as unknown as FileRow;

  if (!ctx.user) return { error: 'Unauthorized', status: 401 };

  const { accountId, jobId } = await resolveParent(admin, fileRow);
  const roles: AppRole[] = ctx.roles;
  const isAdmin = roles.includes('admin');

  // Admin-only files: admins only.
  if (fileRow.visibility === 'admin_only' && !isAdmin) {
    return { error: 'Forbidden', status: 403 };
  }

  // Partner-only files: staff with quote capability or admin (never customers/digitizers).
  if (fileRow.visibility === 'partner' && !isAdmin && !roles.includes('manager')) {
    return { error: 'Forbidden', status: 403 };
  }

  if (isAdmin) {
    const { data } = await admin.storage.from(fileRow.bucket).createSignedUrl(fileRow.object_path, expiresIn);
    if (data?.signedUrl) return { signedUrl: data.signedUrl, expiresIn };
    return { error: 'Sign failed', status: 500 };
  }

  if (roles.includes('customer')) {
    const accounts = await customerAccounts(admin, ctx.user.id);
    if (accountId && accounts.has(accountId) && fileRow.visibility === 'customer') {
      const { data } = await admin.storage.from(fileRow.bucket).createSignedUrl(fileRow.object_path, expiresIn);
      if (data?.signedUrl) return { signedUrl: data.signedUrl, expiresIn };
      return { error: 'Sign failed', status: 500 };
    }
    return { error: 'Forbidden', status: 403 };
  }

  if (roles.includes('manager') || roles.includes('support')) {
    const accounts = await managedAccounts(admin, ctx.user.id);
    if (accountId && accounts.has(accountId) && (fileRow.visibility === 'customer' || fileRow.visibility === 'staff')) {
      const { data } = await admin.storage.from(fileRow.bucket).createSignedUrl(fileRow.object_path, expiresIn);
      if (data?.signedUrl) return { signedUrl: data.signedUrl, expiresIn };
      return { error: 'Sign failed', status: 500 };
    }
    return { error: 'Forbidden', status: 403 };
  }

  if (roles.includes('production')) {
    // Production reads working files ('staff') and a customer's own uploaded
    // artwork ('customer') for jobs they are actively assigned to.
    if ((fileRow.visibility === 'staff' || fileRow.visibility === 'customer')
        && jobId && (await hasJob(admin, ctx.user.id, jobId))) {
      const { data } = await admin.storage.from(fileRow.bucket).createSignedUrl(fileRow.object_path, expiresIn);
      if (data?.signedUrl) return { signedUrl: data.signedUrl, expiresIn };
      return { error: 'Sign failed', status: 500 };
    }
    return { error: 'Forbidden', status: 403 };
  }

  return { error: 'Forbidden', status: 403 };
}
