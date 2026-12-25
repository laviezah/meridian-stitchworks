// Clean up test debris from aborted runs: SUP-TEST orphan jobs + their children,
// and @example.com auth users + their profiles/role assignments/staff profiles.
// Read-only inspection first, then deletes scoped to those patterns only.
import { createClient } from '@supabase/supabase-js';
const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

(async () => {
  // orphan jobs from aborted runs (fixed SUP-TEST-1/2 refs)
  const { data: orph } = await supa.from('production_jobs').select('id').like('job_reference', 'SUP-TEST-%');
  const jobIds = (orph || []).map(r => r.id);
  console.log('orphan SUP-TEST jobs:', jobIds.length);
  if (jobIds.length) {
    await supa.from('workflow_events').delete().in('entity_id', jobIds);
    await supa.from('job_assignments').delete().in('job_id', jobIds);
    await supa.from('production_jobs').delete().in('id', jobIds);
  }
  // @example.com auth users (test fixtures)
  const { data: usersData } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const users = usersData?.users || [];
  const testEmails = users.filter(u => u.email && u.email.endsWith('@example.com'));
  console.log('@example.com users:', testEmails.length);
  const pids = [];
  for (const u of testEmails) {
    const { data: p } = await supa.from('profiles').select('id').eq('id', u.id).maybeSingle();
    if (p) pids.push(p.id);
    await supaAdmin.auth.admin.deleteUser(u.id).catch(() => {});
  }
  if (pids.length) {
    await supa.from('user_role_assignments').delete().in('profile_id', pids);
    await supa.from('staff_profiles').delete().in('profile_id', pids);
    await supa.from('profiles').delete().in('id', pids);
  }
  console.log('cleanup done');
})().catch(e => { console.error('cleanup error:', e.message); process.exit(1); });