// DB integration: submit → auto-assign manager + notify manager/admin;
// status change → notify customer; notifications RLS (own read/update, admin all);
// manager scoping (can review assigned account, not others). Pure logic via review.ts.
import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import { canReview, isValidTransition } from '../src/lib/manager/review.ts';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const svc = createClient(URL, SVC, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x); } };
const svcIns = async (t, row) => { const { data, error } = await svc.from(t).insert(row).select('id'); if (error) throw new Error(t + ': ' + error.message); return data[0].id; };
const asUser = async (email, password = 'TestPass123!') => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
const countWhere = async (c, t, col, val) => { const { data, error } = await c.from(t).select('id').eq(col, val); if (error) throw new Error(t + ': ' + error.message); return data.length; };
const roleId = async (key) => (await svc.from('system_roles').select('id').eq('key', key).single()).data.id;

const TAG = 'MQ-' + Date.now();
const mk = n => `msw-mq-${n}-${Date.now()}@example.com`;
const ids = {};
for (const [k, n] of [['custC', 'custC'], ['custD', 'custD'], ['mgr1', 'mgr1'], ['mgr2', 'mgr2'], ['admin', 'admin']]) {
  const email = mk(n);
  const { data } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  ids[k] = { email, uid: data.user.id };
}
const signin = k => asUser(ids[k].email);

// accounts
const custCC = await signin('custC');
const custDC = await signin('custD');
const accA = (await custCC.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
const accB = (await custDC.rpc('create_customer_account', { p_name: TAG + ' B' })).data;
if (!accA || !accB) throw new Error('account create failed');

// roles
const mgrRole = await roleId('manager'), adminRole = await roleId('admin');
await svc.from('user_role_assignments').insert([
  { profile_id: ids.mgr1.uid, role_id: mgrRole },
  { profile_id: ids.mgr2.uid, role_id: mgrRole },
  { profile_id: ids.admin.uid, role_id: adminRole },
]);
// mgr1 primary on A, mgr2 primary on B
await svc.from('manager_client_assignments').insert([
  { manager_profile_id: ids.mgr1.uid, account_id: accA, assignment_type: 'primary', assigned_by: ids.admin.uid },
  { manager_profile_id: ids.mgr2.uid, account_id: accB, assignment_type: 'primary', assigned_by: ids.admin.uid },
]);

const mgr1C = await signin('mgr1');
const mgr2C = await signin('mgr2');
const adminC = await signin('admin');

console.log('\n--- Submit triggers assign + notify ---');
// customer submits via their own client (realistic path)
const ref = 'MSW-TEST-' + Date.now().toString(36);
const { data: qr, error: qre } = await custCC.from('quote_requests').insert({
  account_id: accA, submitted_by_profile_id: ids.custC.uid, category: 'patches',
  status: 'submitted', contact_preference: 'email', reference: ref,
}).select('id, reference, assigned_manager_profile_id').single();
if (qre) throw new Error('submit: ' + qre.message);
ok('submit succeeded', !!qr);
const { data: qra } = await adminC.from('quote_requests').select('assigned_manager_profile_id').eq('id', qr.id).single();
ok('trigger assigned primary manager mgr1', qra?.assigned_manager_profile_id === ids.mgr1.uid, 'got=' + qra?.assigned_manager_profile_id);
ok('manager mgr1 notified (quote_request.new)', (await countWhere(adminC, 'notifications', 'recipient_profile_id', ids.mgr1.uid)) === 1);
ok('admin notified (quote_request.new)', (await countWhere(adminC, 'notifications', 'recipient_profile_id', ids.admin.uid)) === 1);

console.log('\n--- Manager review: status change notifies customer ---');
const { data: upd, error: upe } = await mgr1C.from('quote_requests').update({ status: 'under_review' }).eq('id', qr.id).select('id, status');
ok('mgr1 can review (move to under_review)', !upe && upd?.length === 1, upe?.message);
ok('customer notified (status_changed)', (await countWhere(adminC, 'notifications', 'recipient_profile_id', ids.custC.uid)) === 1);
{
  const { data: n } = await adminC.from('notifications').select('event_key,payload').eq('recipient_profile_id', ids.custC.uid).limit(1).single();
  ok('customer notification reflects under_review', n?.event_key === 'quote_request.status_changed' && n?.payload?.status === 'under_review', JSON.stringify(n));
}

console.log('\n--- Notifications RLS ---');
ok('customer sees only own notifications (1)', (await countWhere(custCC, 'notifications', 'recipient_profile_id', ids.custC.uid)) === 1);
ok('manager sees own notification (1)', (await countWhere(mgr1C, 'notifications', 'recipient_profile_id', ids.mgr1.uid)) === 1);
ok('admin own new notification (1)', (await countWhere(adminC, 'notifications', 'recipient_profile_id', ids.admin.uid)) === 1);
{
  const { data: nonAdmin } = await adminC.from('notifications').select('id').neq('recipient_profile_id', ids.admin.uid);
  ok('admin can see non-admin notifications (>=2)', (nonAdmin?.length ?? 0) >= 2, 'got=' + nonAdmin?.length);
}
// customer cannot update the manager's notification read_at
{
  const { data: mgrNotifs } = await adminC.from('notifications').select('id').eq('recipient_profile_id', ids.mgr1.uid).limit(1).single();
  const { data, error } = await custCC.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', mgrNotifs.id);
  ok('customer cannot update manager notification read_at (0 rows)', !error && (data?.length ?? 0) === 0);
}
// customer can update own read_at
{
  const { data: custNotifs } = await adminC.from('notifications').select('id').eq('recipient_profile_id', ids.custC.uid).limit(1).single();
  const { data: custUpd, error: custUpdE } = await custCC.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', custNotifs.id).select('id, read_at');
  const { data: verifyRow } = await adminC.from('notifications').select('read_at').eq('id', custNotifs.id).single();
  ok('customer can update own read_at (verified via admin)', !custUpdE && verifyRow?.read_at != null, 'updLen=' + custUpd?.length + ' err=' + custUpdE?.message + ' read_at=' + verifyRow?.read_at);
}

console.log('\n--- Manager scoping (RLS on quote_requests) ---');
ok('mgr1 sees accA request', (await countWhere(mgr1C, 'quote_requests', 'id', qr.id)) === 1);
ok('mgr2 CANNOT see accB-adjacent mgr1 account (accA) request', (await countWhere(mgr2C, 'quote_requests', 'id', qr.id)) === 0);
{
  const { data, error } = await mgr2C.from('quote_requests').update({ status: 'closed' }).eq('id', qr.id);
  ok('mgr2 cannot update accA request (0 rows)', !error && (data?.length ?? 0) === 0);
}
// pure logic: authorization mirrors the API rule
ok('canReview mgr1 assigned=true', canReview({ role: 'manager', isAdmin: false, assignedToMe: true }));
ok('canReview mgr2 not assigned to A=false', !canReview({ role: 'manager', isAdmin: false, assignedToMe: false }));
ok('canReview admin', canReview({ role: 'admin', isAdmin: true, assignedToMe: false }));
ok('canReview customer=false', !canReview({ role: 'customer', isAdmin: false, assignedToMe: true }));
ok('isValidTransition under_review->ready_to_quote', isValidTransition('under_review', 'ready_to_quote'));
ok('isValidTransition under_review->submitted invalid', !isValidTransition('under_review', 'submitted'));

console.log(`\n==== ${pass} passed, ${fail} failed ====`);

// cleanup
await svc.from('notifications').delete().eq('recipient_profile_id', ids.custC.uid);
await svc.from('notifications').delete().eq('recipient_profile_id', ids.mgr1.uid);
await svc.from('notifications').delete().eq('recipient_profile_id', ids.admin.uid);
await svc.from('quote_requests').delete().eq('id', qr.id);
await svc.from('manager_client_assignments').delete().in('account_id', [accA, accB]);
await svc.from('user_role_assignments').delete().in('profile_id', [ids.mgr1.uid, ids.mgr2.uid, ids.admin.uid]);
await svc.from('customer_account_memberships').delete().in('account_id', [accA, accB]);
await svc.from('customer_accounts').delete().in('id', [accA, accB]);
for (const k of Object.keys(ids)) await admin.auth.admin.deleteUser(ids[k].uid);
console.log('cleaned up');
process.exit(fail ? 1 : 0);
