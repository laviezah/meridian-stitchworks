// Shared helpers for the Admin client-assignment + unassigned-queue APIs.
// The routes must have already verified an admin session (hasRole 'admin').
// Reads use the user's server client (admin RLS: customer_accounts is_admin,
// manager_client_assignments admin_all, profiles_select_staff includes admin);
// audit appends use the service client (no activity_events INSERT policy) — see
// the routes.

export const PENDING_STATUSES = [
  'submitted',
  'under_review',
  'awaiting_customer_information',
  'ready_to_quote',
];

export type AssignmentRow = {
  id: string;
  manager_profile_id: string;
  account_id: string;
  assignment_type: 'primary' | 'cover';
  status: 'active' | 'ended';
  assigned_by: string;
  assigned_at: string;
  ended_at: string | null;
  reason: string | null;
  manager_name: string | null;
};

// Minimal structural type so the helper stays decoupled from the client factory.
export type SupabaseLike = { from: (table: string) => any };

async function attachManagerNames(supabase: SupabaseLike, rows: any[]): Promise<AssignmentRow[]> {
  const ids = [...new Set((rows ?? []).map((r: any) => r.manager_profile_id).filter(Boolean))];
  const names: Record<string, string | null> = {};
  if (ids.length) {
    const { data: profs } = await supabase.from('profiles').select('id, full_name').in('id', ids);
    for (const p of profs ?? []) names[p.id] = p.full_name ?? null;
  }
  return (rows ?? []).map((r: any) => ({ ...r, manager_name: names[r.manager_profile_id] ?? null }));
}

/** Active assignment rows for one account (or all), with manager display names. */
export async function listAssignments(supabase: SupabaseLike, accountId?: string): Promise<AssignmentRow[]> {
  let q = supabase
    .from('manager_client_assignments')
    .select('id, manager_profile_id, account_id, assignment_type, status, assigned_by, assigned_at, ended_at, reason')
    .order('assigned_at', { ascending: false });
  if (accountId) q = q.eq('account_id', accountId);
  const { data, error } = await q;
  if (error) throw error;
  return attachManagerNames(supabase, data ?? []);
}

/** All customer accounts with their active assignment summary + pending-request counts. */
export async function listAccountsWithAssignments(supabase: SupabaseLike) {
  const { data: accounts, error: aErr } = await supabase
    .from('customer_accounts')
    .select('id, name, created_at')
    .order('created_at', { ascending: false });
  if (aErr) throw aErr;

  const { data: assigns, error: sErr } = await supabase
    .from('manager_client_assignments')
    .select('id, manager_profile_id, account_id, assignment_type, status, assigned_at, ended_at, reason')
    .eq('status', 'active');
  if (sErr) throw sErr;

  const rows = assigns ?? [];
  const byAccount = new Map<string, any[]>();
  for (const r of rows) {
    if (!byAccount.has(r.account_id)) byAccount.set(r.account_id, []);
    byAccount.get(r.account_id)!.push(r);
  }
  const named = await attachManagerNames(supabase, rows);

  const { data: pending } = await supabase
    .from('quote_requests')
    .select('account_id')
    .in('status', PENDING_STATUSES);
  const counts = new Map<string, number>();
  for (const r of pending ?? []) counts.set(r.account_id, (counts.get(r.account_id) ?? 0) + 1);

  return (accounts ?? []).map((a: any) => {
    const list = (byAccount.get(a.id) ?? []).map((r: any) => named.find((n: any) => n.id === r.id)!);
    const primary = list.find((r: any) => r.assignment_type === 'primary') ?? null;
    return {
      account_id: a.id,
      name: a.name,
      created_at: a.created_at,
      pending_requests: counts.get(a.id) ?? 0,
      is_unassigned: !primary,
      primary,
      covers: list.filter((r: any) => r.assignment_type === 'cover'),
      assignments: list,
    };
  });
}

/** The Unassigned clients queue: accounts with no active primary manager, ordered by pending requests then newest. */
export async function unassignedAccounts(supabase: SupabaseLike) {
  const all = await listAccountsWithAssignments(supabase);
  return all
    .filter((a: any) => a.is_unassigned)
    .sort((x: any, y: any) => (Number(y.pending_requests) - Number(x.pending_requests)) || (new Date(y.created_at).getTime() - new Date(x.created_at).getTime()));
}
