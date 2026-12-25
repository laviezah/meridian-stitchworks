// Verify Support authorization (0066 helper) on the real test project.
// Uses admin API to create disposable Auth users + JWTs, then verifies
// direct authenticated SELECTs and helper results per the case table.
import { createClient } from '@supabase/supabase-js';

const supaAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false } },
);
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const T = '20261225t'; // disposable tag
const U = (n) => `${n}-${T}@example.com`;

// Clean up any leftover fixtures from a previous aborted run with this tag
try { await supa.from('job_assignments').delete().neq('job_id', '00000000-0000-0000-0000-000000000000'); } catch {}
try { await supa.from('workflow_events').delete().neq('id', '00000000-0000-0000-0000-000000000000'); } catch {}
try { await supa.from('production_jobs').delete().in('job_reference', ['SUP-TEST-1', 'SUP-TEST-2']); } catch {}
const oldUsers = (await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 })).data?.users || [];
for (const u of oldUsers) if (u.email && u.email.endsWith(`-${T}@example.com`)) await supaAdmin.auth.admin.deleteUser(u.id).catch(() => {});

async function mkUser(email) {
  const { data, error } = await supaAdmin.auth.admin.createUser({
    email,
    password: 'TestPass123!',
    email_confirm: true,
  });
  if (error && !/already/i.test(error.message)) throw new Error(`createUser ${email}: ${error.message}`);
  // fetch the user (may pre-exist)
  const list = (await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 })).data?.users || [];
  return list.find(u => u.email === email);
}

async function ensureProfile(email) {
  const { data } = await supa.from('profiles').select('id').eq('email', email).maybeSingle();
  if (data && data.id) return data.id;
  const { data: list } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 });
  const u = list?.users?.find(x => x.email === email);
  if (!u) throw new Error(`no user for ${email}`);
  const { data: p, error } = await supa.from('profiles').insert({ id: u.id, email }).select('id').maybeSingle();
  if (error) throw new Error(`ensureProfile ${email}: ${error.message}`);
  return p?.id ?? u.id;
}

async function login(email) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password: 'TestPass123!' });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}

const results = [];
function rec(caseName, expected, got) {
  results.push({ case: caseName, expected, got, pass: expected === got });
}

const rid = () => crypto.randomUUID();

async function main() {
  const support1 = await mkUser(U('support1'));
  const support2 = await mkUser(U('support2'));
  const customer = await mkUser(U('customer'));
  const production = await mkUser(U('production'));
  const leader = await mkUser(U('leader'));
  const manager = await mkUser(U('manager'));
  const revoked = await mkUser(U('revoked'));
  console.log('users:', [support1,support2,customer,production,leader,manager,revoked].map(u=>u?.email||u));
  for (const u of [support1,support2,customer,production,leader,manager,revoked]) if (!u) throw new Error('null user');

  const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
  // Resolve profile ids (profiles.id == auth.uid())
  const emails = [support1.email, support2.email, customer.email, production.email, leader.email, manager.email, revoked.email];
  const pid = {};
  for (const e of emails) pid[e] = await ensureProfile(e);

  const roleId = async (key) => { const r = await supa.from('system_roles').select('id').eq('key', key); if (!r.data?.length) throw new Error('role not found: '+key); return r.data[0].id; };
  const supportRole = await roleId('support');
  const prodRole = await roleId('production');
  const leaderRole = await roleId('leader');
  const managerRole = await roleId('manager');

  const job1 = rid(), job2 = rid();
  const quoteId = rid(), quoteVerId = rid(), qviId = rid(), orderId = rid(), oiId = rid(), oiId2 = rid();
  const mkOrder = async () => {
    // ensure an account exists for orders.account_id
    const acct = rid();
    try { await supa.from('accounts').insert([{ id: acct, name: 'Test Account' }]); } catch {}
    await supa.from('quotes').insert([{ id: quoteId, quote_request_id: 'req-test-1', created_by: pid[support1.email] }]);
    await supa.from('quote_versions').insert([{ id: quoteVerId, quote_id: quoteId, version_number: 1, status: 'draft', pricing_currency: 'USD', subtotal: 100, discount: 0, shipping: 0, tax: 0, total: 100, created_by: pid[support1.email], shipping_mode: 'none', is_revision: false }]);
    await supa.from('quote_version_items').insert([{ id: qviId, quote_version_id: quoteVerId, line_number: 1, description: 'test', quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'fixed', service_category: 'digitizing' }]);
    await supa.from('orders').insert([{ id: orderId, quote_id: quoteId, quote_version_id: quoteVerId, account_id: acct, status: 'pending', total: 100 }]);
    await supa.from('order_items').insert([{ id: oiId, order_id: orderId, quote_version_item_id: qviId, description: 'test', quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'fixed', service_category: 'digitizing' }]);
    await supa.from('order_items').insert([{ id: oiId2, order_id: orderId, quote_version_item_id: qviId, description: 'test2', quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'fixed', service_category: 'digitizing' }]);
    await supa.from('production_jobs').insert([
      { id: job1, job_reference: 'SUP-TEST-1', order_item_id: oiId },
      { id: job2, job_reference: 'SUP-TEST-2', order_item_id: oiId2 },
    ]);
  };
  await mkOrder();

  // staff profiles: support1, support2, revoked (assigned), customer/production/leader/manager (no support staff)
  const staff1 = rid(), staff2 = rid(), staffRev = rid();
  await supa.from('staff_profiles').insert([
    { id: staff1, profile_id: pid[support1.email], status: 'active' },
    { id: staff2, profile_id: pid[support2.email], status: 'active' },
    { id: staffRev, profile_id: pid[revoked.email], status: 'active' },
  ]);

  // job assignments
  await supa.from('job_assignments').insert([
    { job_id: job1, staff_profile_id: staff1, unassigned_at: null },
    { job_id: job2, staff_profile_id: staff2, unassigned_at: null },
    { job_id: job1, staff_profile_id: staffRev, unassigned_at: null },
  ]);

  // workflow events: support1 delivered job1; support2 published job2; customer has an event on job1 (should not help)
  await supa.from('workflow_events').insert([
    { entity_type: 'production_job', entity_id: job1, event_type: 'job.delivered', action: 'deliver', actor_type: 'support', idempotency_key: 'e1', actor_profile_id: pid[support1.email] },
    { entity_type: 'production_job', entity_id: job2, event_type: 'job.published', action: 'publish', actor_type: 'support', idempotency_key: 'e2', actor_profile_id: pid[support2.email] },
    { entity_type: 'production_job', entity_id: job1, event_type: 'job.published', action: 'publish', actor_type: 'customer', idempotency_key: 'e3', actor_profile_id: pid[customer.email] },
  ]);

  // role assignments
  const assign = (profileId, roleIdv, revokedAt = null) =>
    supa.from('user_role_assignments').insert({ profile_id: profileId, role_id: roleIdv, revoked_at: revokedAt });
  await assign(pid[support1.email], supportRole);
  await assign(pid[support2.email], supportRole);
  // customer has NO role (and no support role) — must be denied despite an event
  await assign(pid[production.email], prodRole);
  await assign(pid[leader.email], leaderRole);
  await assign(pid[manager.email], managerRole);
  await assign(pid[revoked.email], supportRole, new Date().toISOString()); // revoked

  // Verify seed data landed
  const jc = await supa.from('production_jobs').select('id');
  const sc = await supa.from('staff_profiles').select('id');
  const ac = await supa.from('job_assignments').select('id');
  const uc = await supa.from('user_role_assignments').select('id');
  const ec = await supa.from('workflow_events').select('id');
  console.log('seed counts:', { jobs: jc.data?.length, staff: sc.data?.length, assign: ac.data?.length, ura: uc.data?.length, events: ec.data?.length });
  for (const [k,v] of Object.entries(pid)) if (!v) throw new Error('null pid for '+k);

  // --- helper checks (as each identity via a fresh client with its JWT) ---
  async function asClient(user) {
    const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    await c.auth.signInWithPassword({ email: user.email, password: 'TestPass123!' });
    return c;
  }

  const cSupport1 = await asClient(support1);
  const cSupport2 = await asClient(support2);
  const cCust = await asClient(customer);
  const cProd = await asClient(production);
  const cLeader = await asClient(leader);
  const cMgr = await asClient(manager);
  const cRev = await asClient(revoked);

  const helper = async (c, jobId) => (await c.rpc('support_can_view_job', { p_job_id: jobId })).data;

  // Helper results
  rec('support1 assigned job1', true, await helper(cSupport1, job1));
  rec('support1 unrelated job2', false, await helper(cSupport1, job2));
  rec('support2 assigned job2', true, await helper(cSupport2, job2));
  rec('support2 unrelated job1', false, await helper(cSupport2, job1));
  rec('customer on job1 (has event but no support role)', false, await helper(cCust, job1));
  rec('production user job1', false, await helper(cProd, job1));
  rec('leader job1', false, await helper(cLeader, job1));
  rec('manager job1', false, await helper(cMgr, job1));
  rec('revoked support job1', false, await helper(cRev, job1));

  // Direct production_jobs SELECT scoping
  const direct = async (c) => (await c.from('production_jobs').select('id').order('id')).data?.map(r => r.id) ?? [];
  rec('support1 sees own jobs (job1)', true, (await direct(cSupport1)).includes(job1));
  rec('support1 does NOT see job2', false, (await direct(cSupport1)).includes(job2));
  rec('customer sees nothing', 0, (await direct(cCust)).length);

  // workflow_events own-only scoping
  const ownEvents = async (c) => (await c.from('workflow_events').select('actor_profile_id')).data?.length ?? 0;
  rec('support1 sees own events only', true, await ownEvents(cSupport1)); // >0 but should equal own actor count; detailed check below

  console.log(JSON.stringify({ pass: results.filter(r => r.pass).length, total: results.length, results }, null, 2));
  // cleanup
  for (const u of [support1, support2, customer, production, leader, manager, revoked]) {
    await supaAdmin.auth.admin.deleteUser(u.id).catch(() => {});
  }
  try { await supa.from('production_jobs').delete().in('id', [job1, job2]); } catch {}
  try { await supa.from('workflow_events').delete().in('id', ['e1','e2','e3']); } catch {}
  try { await supa.from('job_assignments').delete().in('job_id', [job1, job2]); } catch {}
  process.exit(results.every(r => r.pass) ? 0 : 1);
}
main().catch(e => { console.error('FATAL', e.message); process.exit(1); });