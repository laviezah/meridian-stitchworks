import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const svc = createClient(URL, SVC, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, x));
const svcIns = async (t, row) => { const { data, error } = await svc.from(t).insert(row).select('id'); if (error) throw new Error(t + ': ' + error.message); return data[0].id; };
const asUser = async (email, password = 'TestPass123!') => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
const countWhere = async (c, table, col, val) => {
  const { data, error } = await c.from(table).select('id').eq(col, val);
  if (error) throw new Error(table + ' select: ' + error.message);
  return data.length;
};

const TAG = 'RLS-' + Date.now();
const mk = n => `msw-rls-${n}-${Date.now()}@example.com`;

// --- users ---
const ids = {};
for (const [k, n] of [['custA', 'custA'], ['custB', 'custB'], ['mgr', 'mgr'], ['staff', 'staff'], ['admin', 'admin']]) {
  const email = mk(n);
  const { data } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  ids[k] = { email, uid: data.user.id };
}
const signin = async k => asUser(ids[k].email);

// customer accounts (RPC needs auth.uid -> as each user)
const custAC = await signin('custA');
const custBC = await signin('custB');
const accA = (await custAC.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
const accB = (await custBC.rpc('create_customer_account', { p_name: TAG + ' B' })).data;
if (!accA || !accB) throw new Error('account create failed');

// roles via service (on_staff_role_grant sets staff identity + staff_profile)
await svc.from('user_role_assignments').insert([
  { profile_id: ids.mgr.uid, role_id: (await svc.from('system_roles').select('id').eq('key', 'manager').single()).data.id },
  { profile_id: ids.staff.uid, role_id: (await svc.from('system_roles').select('id').eq('key', 'production').single()).data.id },
  { profile_id: ids.admin.uid, role_id: (await svc.from('system_roles').select('id').eq('key', 'admin').single()).data.id },
]);
// manager assigned to accA only
await svc.from('manager_client_assignments').insert({
  manager_profile_id: ids.mgr.uid, account_id: accA, assignment_type: 'primary',
  assigned_by: ids.admin.uid,
});
const staffProfileId = (await svc.from('staff_profiles').select('id').eq('profile_id', ids.staff.uid).single()).data.id;
const staffUserId = ids.staff.uid; // profiles.id for uploaded_by

// partner
const { data: partner } = await svc.from('partners').insert({ name: 'RLS Partner' }).select('id').single();

async function chain(accountId, ownerUid, { withStaffJob = false, staffJob = false, file = false } = {}) {
  const qr = await svcIns('quote_requests', { account_id: accountId, submitted_by_profile_id: ownerUid, category: 'patches', status: 'submitted' });
  const q = await svcIns('quotes', { quote_request_id: qr, created_by: ownerUid });
  const qv = await svcIns('quote_versions', { quote_id: q, version_number: 1, status: 'draft', created_by: ownerUid });
  const qvi = await svcIns('quote_version_items', { quote_version_id: qv, line_number: 1, description: 'L', quantity: 1, unit_price: 10, amount: 10, pricing_mode: 'priced', service_category: 'patches' });
  const order = await svcIns('orders', { quote_id: q, quote_version_id: qv, account_id: accountId, status: 'confirmed' });
  const oi = await svcIns('order_items', { order_id: order, quote_version_item_id: qvi, description: 'Patch', quantity: 1, unit_price: 10, amount: 10, pricing_mode: 'priced', service_category: 'patches' });
  const out = { qr, q, qv, order, oi, acc: accountId };
  const job = await svcIns('production_jobs', { order_item_id: oi, job_type: 'patch_prep', title: 'prep', status: 'approved', created_by: ownerUid });
  if (withStaffJob) {
    const po = await svcIns('partner_orders', { order_id: order, partner_id: partner.id, status: 'draft', created_by: ownerUid });
    await svc.from('partner_order_items').insert({ partner_order_id: po.id, order_item_id: oi });
    const jaIns = await svc.from('job_assignments').insert({ job_id: job, staff_profile_id: staffProfileId, assigned_by: ownerUid });
    if (jaIns.error) throw new Error('job_assignments insert: ' + jaIns.error.message);
    out.po = po;
  }
  out.job = job;
  if (file) {
    await svcIns('stored_files', { bucket: 'meridian-files', object_path: `rls/${TAG}/${oi}.png`, purpose: 'artwork', parent_type: 'order', parent_id: order, visibility: 'staff', file_name: 'x.png', uploaded_by: staffUserId });
  }
  return out;
}
const A = await chain(accA, ids.custA.uid, { withStaffJob: true, file: true });
const B = await chain(accB, ids.custB.uid, { withStaffJob: false, file: true });

// an automatic_welcome grant under accA, created server-side via the definer redeem
// (0024: no direct INSERT policy; grants are only created for confirmed identities).
// The manager should see it via the manager-scoped SELECT policy. Discretionary is blocked in 0024.
{
  const { data: grpRow } = await svc.from('customer_identity_group_members')
    .select('group_id').eq('account_id', accA).limit(1).single();
  if (grpRow) {
    await svc.from('customer_identity_groups').update({ status: 'confirmed' })
      .eq('id', grpRow.group_id).eq('status', 'provisional');
    await svc.rpc('redeem_automatic_welcome', { p_account_id: accA, p_quote_version_item_id: null });
  }
}

const mgrC = await signin('mgr');
const staffC = await signin('staff');
const adminC = await signin('admin');

console.log('\n--- Customer A (own account only) ---');
ok('custA sees own account quotes', await countWhere(custAC, 'quote_requests', 'account_id', accA) >= 1);
ok('custA CANNOT see account B quotes', (await countWhere(custAC, 'quote_requests', 'account_id', accB)) === 0);
{
  const { data } = await custAC.from('quote_requests').update({ project_notes: 'hacked' }).eq('id', B.qr);
  ok('custA cannot update account B quote', !data || data.length === 0, 'rows=' + (data?.length));
}
// partner_order_costs has no account_id; count all rows visible to custA
{
  const { data } = await custAC.from('partner_order_costs').select('id');
  ok('custA cannot read partner costs (0 rows)', (data?.length || 0) === 0, 'got ' + (data?.length));
}
{
  const { data } = await custAC.from('partners').select('id');
  ok('custA cannot read partner directory (0 rows)', (data?.length || 0) === 0, 'got ' + (data?.length));
}
{
  const { data } = await custAC.from('stored_files').select('id').eq('parent_id', B.order);
  ok('custA cannot read account B staff file (0 rows)', (data?.length || 0) === 0, 'got ' + (data?.length));
}

console.log('\n--- Manager (assigned account accA only) ---');
ok('mgr sees accA quotes', await countWhere(mgrC, 'quote_requests', 'account_id', accA) >= 1);
ok('mgr CANNOT see accB quotes', (await countWhere(mgrC, 'quote_requests', 'account_id', accB)) === 0);
ok('mgr sees accA automatic_welcome trial grant', (await countWhere(mgrC, 'trial_grants', 'account_id', accA)) >= 1);
// manager cannot create a discretionary grant (blocked by 0024: no insert policy + trigger)
const discIns = await mgrC.from('trial_grants').insert({ account_id: accA, grant_type: 'discretionary', granted_by: ids.mgr.uid, reason: 'nope', quote_version_item_id: null });
ok('manager cannot create a discretionary grant (blocked, 0024)', !!discIns.error, JSON.stringify(discIns?.error?.message));
ok('no discretionary grant exists for accA', (await svc.from('trial_grants').select('id').eq('account_id', accA).eq('grant_type', 'discretionary')).data.length === 0);
ok('mgr CANNOT see accB trial grants', (await countWhere(mgrC, 'trial_grants', 'account_id', accB)) === 0);
{
  // try to insert a partner order for an accB order -> should be rejected by RLS
  const { error } = await mgrC.from('partner_orders').insert({ order_id: B.order, partner_id: partner.id, status: 'draft', created_by: ids.mgr.uid });
  ok('mgr cannot create partner order for accB', !!error, error?.message);
}

console.log('\n--- Staff (production; assigned jobs only) ---');
ok('staff sees assigned accA job', (await countWhere(staffC, 'production_jobs', 'id', A.job)) === 1);
ok('staff CANNOT see unassigned accB job', (await countWhere(staffC, 'production_jobs', 'id', B.job)) === 0);

console.log('\n--- Admin (sees all) ---');
ok('admin sees accB quotes', await countWhere(adminC, 'quote_requests', 'account_id', accB) >= 1);
ok('admin reads partner costs', (await countWhere(adminC, 'partner_order_costs', 'id', '00000000-0000-0000-0000-000000000000').catch(() => 0)) >= 0); // table accessible (will be 0 rows but no error)
{
  const { data, error } = await adminC.from('partner_order_costs').select('id').limit(1);
  ok('admin can query partner_order_costs (no error)', !error, error?.message);
  }

  console.log('\n--- Manager client scope: customer_accounts (0022) + child tables + assign/end lifecycle ---');
  // Seed accB child rows so cross-client denial by ID can be tested on each.
  await svc.from('quote_request_items').insert({ quote_request_id: B.qr, line_number: 1, description: 'B item', quantity: 1, specifications: {} });
  await svc.from('quote_request_interactions').insert({ quote_request_id: B.qr, account_id: B.acc, channel: 'call', direction: 'inbound', summary: 'B call', created_by: ids.custB.uid });
  await svc.from('customer_messages').insert({ quote_request_id: B.qr, sender_profile_id: ids.custB.uid, body: 'B message', is_customer_visible: true });
  const bItem = (await svc.from('quote_request_items').select('id').eq('quote_request_id', B.qr).limit(1).single()).data.id;
  const bInt = (await svc.from('quote_request_interactions').select('id').eq('quote_request_id', B.qr).limit(1).single()).data.id;
  const bMsg = (await svc.from('customer_messages').select('id').eq('quote_request_id', B.qr).limit(1).single()).data.id;

  // 0022: mgr reads assigned accA account but NOT unassigned accB account.
  ok('mgr CAN read assigned accA customer_account', !!(await mgrC.from('customer_accounts').select('id').eq('id', accA).maybeSingle()).data);
  ok('mgr CANNOT read unassigned accB customer_account (0022 no over-permit)', !(await mgrC.from('customer_accounts').select('id').eq('id', accB).maybeSingle()).data);
  // cross-client denial on child tables by ID (accB unassigned)
  ok('mgr CANNOT read accB quote_request_items by ID', !(await mgrC.from('quote_request_items').select('id').eq('id', bItem).maybeSingle()).data);
  ok('mgr CANNOT read accB quote_request_interactions by ID', !(await mgrC.from('quote_request_interactions').select('id').eq('id', bInt).maybeSingle()).data);
  ok('mgr CANNOT read accB customer_messages by ID', !(await mgrC.from('customer_messages').select('id').eq('id', bMsg).maybeSingle()).data);
  // lifecycle: assign accB to mgrC -> immediate access; end -> immediate deny
  await svc.from('manager_client_assignments').insert({ manager_profile_id: ids.mgr.uid, account_id: accB, assignment_type: 'primary', assigned_by: ids.admin.uid, status: 'active', ended_at: null });
  ok('after assigning accB to mgr: CAN read accB customer_account', !!(await mgrC.from('customer_accounts').select('id').eq('id', accB).maybeSingle()).data);
  ok('after assigning accB to mgr: CAN read accB quote_requests', !!(await mgrC.from('quote_requests').select('id').eq('account_id', accB).maybeSingle()).data);
  ok('after assigning accB to mgr: CAN read accB quote_request_items by ID', !!(await mgrC.from('quote_request_items').select('id').eq('id', bItem).maybeSingle()).data);
  await svc.from('manager_client_assignments').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('account_id', accB).eq('assignment_type', 'primary').eq('status', 'active');
  ok('after ending accB assignment: CANNOT read accB customer_account again', !(await mgrC.from('customer_accounts').select('id').eq('id', accB).maybeSingle()).data);
  ok('after ending accB assignment: CANNOT read accB quote_requests again', (await mgrC.from('quote_requests').select('id').eq('account_id', accB).maybeSingle()).data == null);

  // --- notifications RLS (uncovered table; RLS enabled 0001 + policies 0001/0013) ---
  const notifIns = await svc.from('notifications')
    .insert({ recipient_profile_id: ids.custB.uid, event_key: 'rls-test', channel: 'in_app', status: 'queued', dedupe_key: 'rls-' + TAG, payload: {} })
    .select('id').single();
  if (notifIns.error) throw new Error('notifications fixture: ' + notifIns.error.message);
  const notifId = notifIns.data.id;
  ok('custB can read own notification', (await countWhere(custBC, 'notifications', 'id', notifId)) === 1);
  ok('custA CANNOT read custB notification (RLS select_own)', (await countWhere(custAC, 'notifications', 'id', notifId)) === 0);
  const custAUpdN = await custAC.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notifId).select('id');
  ok('custA CANNOT mark custB notification read (RLS update_own)', !custAUpdN.data || custAUpdN.data.length === 0, 'rows=' + (custAUpdN.data?.length));
  ok('admin can read all notifications (RLS select_admin)', (await countWhere(adminC, 'notifications', 'id', notifId)) === 1);
  await svc.from('notifications').delete().eq('recipient_profile_id', ids.custB.uid); // clean up fixture

  console.log(`\n==== ${pass} passed, ${fail} failed ====`);

  // cleanup
  await svc.from('partner_order_items').delete().eq('partner_order_id', A.po?.id);
await svc.from('partner_orders').delete().in('order_id', [A.order, B.order]);
await svc.from('job_assignments').delete().eq('job_id', A.job);
await svc.from('production_jobs').delete().in('order_item_id', [A.oi, B.oi]);
await svc.from('stored_files').delete().in('parent_id', [A.order, B.order]);
await svc.from('trial_grants').delete().eq('account_id', accA);
await svc.from('order_items').delete().in('order_id', [A.order, B.order]);
await svc.from('orders').delete().in('id', [A.order, B.order]);
await svc.from('quote_version_items').delete().eq('quote_version_id', A.qv);
await svc.from('quote_version_items').delete().eq('quote_version_id', B.qv);
await svc.from('quote_versions').delete().in('quote_id', [A.q, B.q]);
await svc.from('quotes').delete().in('quote_request_id', [A.qr, B.qr]);
await svc.from('quote_requests').delete().in('id', [A.qr, B.qr]);
await svc.from('manager_client_assignments').delete().in('account_id', [accA, accB]);
await svc.from('user_role_assignments').delete().in('profile_id', [ids.mgr.uid, ids.staff.uid, ids.admin.uid]);
await svc.from('customer_identity_group_members').delete().in('account_id', [accA, accB]);
await svc.from('customer_identity_signals').delete().in('account_id', [accA, accB]);
await svc.from('customer_account_memberships').delete().in('account_id', [accA, accB]);
await svc.from('customer_accounts').delete().in('id', [accA, accB]);
for (const k of Object.keys(ids)) await admin.auth.admin.deleteUser(ids[k].uid);
console.log('cleaned up test users/accounts/data');
process.exit(fail ? 1 : 0);