import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const svc = createClient(URL, SVC, { auth: { persistSession: false } });
const anonClient = createClient(URL, ANON, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, x));
const asUser = async (email, password = 'TestPass123!') => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
// customer_identity_signals is keyed by account_id (no id column)
const seesNoneSigs = async (c, accountIds) => {
  const { data, error } = await c.from('customer_identity_signals').select('account_id');
  if (error) return true;
  const got = new Set((data || []).map(r => r.account_id));
  return accountIds.every(id => !got.has(id));
};
const seesAllSigs = async (c, accountIds) => {
  const { data, error } = await c.from('customer_identity_signals').select('account_id');
  if (error) return false;
  const got = new Set((data || []).map(r => r.account_id));
  return accountIds.every(id => got.has(id));
};
// partner_order_items is keyed by (partner_order_id, order_item_id) (no id column)
const seesNonePOI = async (c, pairs) => {
  const { data, error } = await c.from('partner_order_items').select('partner_order_id, order_item_id');
  if (error) return true;
  const got = new Set((data || []).map(r => r.partner_order_id + ':' + r.order_item_id));
  return pairs.every(([a, b]) => !got.has(a + ':' + b));
};
const seesAllPOI = async (c, pairs) => {
  const { data, error } = await c.from('partner_order_items').select('partner_order_id, order_item_id');
  if (error) return false;
  const got = new Set((data || []).map(r => r.partner_order_id + ':' + r.order_item_id));
  return pairs.every(([a, b]) => got.has(a + ':' + b));
};

const TAG = 'SEC34-' + Date.now();
const mk = n => `msw-sec34-${n}-${Date.now()}@example.com`;

// ---- users + roles ----
const ids = {};
for (const [k, n] of [['admin', 'admin'], ['custA', 'custA'], ['custB', 'custB'], ['mgr', 'mgr'], ['staff', 'staff'], ['support', 'support']]) {
  const email = mk(n);
  const { data } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  ids[k] = { email, uid: data.user.id };
}
const signin = k => asUser(ids[k].email);
const roleId = async k => (await svc.from('system_roles').select('id').eq('key', k).single()).data.id;
await svc.from('user_role_assignments').insert([
  { profile_id: ids.admin.uid, role_id: await roleId('admin') },
  { profile_id: ids.mgr.uid, role_id: await roleId('manager') },
  { profile_id: ids.staff.uid, role_id: await roleId('production') },
  { profile_id: ids.support.uid, role_id: await roleId('support') },
]);

// ---- accounts via the authenticated definer (proves it still works post-RLS) ----
const custAC = await signin('custA');
const custBC = await signin('custB');
const accA = (await custAC.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
const accB = (await custBC.rpc('create_customer_account', { p_name: TAG + ' B' })).data;
ok('create_customer_account (authenticated definer) still works after RLS', !!accA && !!accB, JSON.stringify([accA, accB]));

// ---- seed identity signals via service (owner bypass) for accA/accB/accD ----
// accA/accB signals were written by create_customer_account (definer, owner bypass);
// insert accD (new account) via service to prove the service write path is intact.
const accD = (await svc.from('customer_accounts').insert({ name: TAG + ' D' }).select('id').single()).data.id;
const existingA = (await svc.from('customer_identity_signals').select('account_id').eq('account_id', accA).maybeSingle()).data;
const existingB = (await svc.from('customer_identity_signals').select('account_id').eq('account_id', accB).maybeSingle()).data;
const accDIns = await svc.from('customer_identity_signals').insert({ account_id: accD, business_name: TAG + ' D Co', email_domain: 'example.net', phone: '555-0003', address: '3 St' }).select('account_id');
ok('service/owner can still INSERT identity signals for a new account (server writes intact)', !accDIns.error, accDIns.error?.message);
const sigAccounts = [accA, accB, accD];
ok('identity signals present: accA/accB (definer) + accD (service)', !!(existingA && existingB) && !accDIns.error, JSON.stringify([!!existingA, !!existingB, !accDIns.error]));

// ---- seed one partner_order_items row via service (valid FKs; composite key, no id) ----
const partnerId = (await svc.from('partners').insert({ name: TAG + ' partner' }).select('id').single()).data.id;
const accountC = (await svc.from('customer_accounts').insert({ name: TAG + ' C' }).select('id').single()).data.id;
const insQr = await svc.from('quote_requests').insert({ account_id: accountC, submitted_by_profile_id: ids.admin.uid, category: 'patches', status: 'submitted' }).select('id').single();
const q = await svc.from('quotes').insert({ quote_request_id: insQr.data.id, created_by: ids.admin.uid }).select('id').single();
const qv = await svc.from('quote_versions').insert({ quote_id: q.data.id, version_number: 1, status: 'draft', created_by: ids.admin.uid }).select('id').single();
const qvi = await svc.from('quote_version_items').insert({ quote_version_id: qv.data.id, line_number: 1, description: 'L', quantity: 1, unit_price: 10, amount: 10, pricing_mode: 'priced', service_category: 'patches' }).select('id').single();
const order = await svc.from('orders').insert({ quote_id: q.data.id, quote_version_id: qv.data.id, account_id: accountC, status: 'confirmed' }).select('id').single();
const oi = await svc.from('order_items').insert({ order_id: order.data.id, quote_version_item_id: qvi.data.id, description: 'Patch', quantity: 1, unit_price: 10, amount: 10, pricing_mode: 'priced', service_category: 'patches' }).select('id').single();
const po = await svc.from('partner_orders').insert({ order_id: order.data.id, partner_id: partnerId, status: 'draft', created_by: ids.admin.uid }).select('id').single();
const poiIns = await svc.from('partner_order_items').insert({ partner_order_id: po.data.id, order_item_id: oi.data.id }).select('partner_order_id, order_item_id');
ok('seeded partner_order_items row via service', !poiIns.error && poiIns.data?.length === 1, poiIns.error?.message);
const poiPair = [po.data.id, oi.data.id];

// ---- role clients ----
const adminC = await signin('admin');
const mgrC = await signin('mgr');
const staffC = await signin('staff');
const supportC = await signin('support');
const custACl = await signin('custA');

console.log('\n=== customer_identity_signals access (keyed by account_id) ===');
ok('anon cannot read identity signals', await seesNoneSigs(anonClient, sigAccounts));
ok('customer cannot read own/others identity signals directly (RLS admin-only)', await seesNoneSigs(custACl, sigAccounts));
ok('Manager cannot read identity signals', await seesNoneSigs(mgrC, sigAccounts));
ok('production staff cannot read identity signals', await seesNoneSigs(staffC, sigAccounts));
ok('Support cannot read identity signals', await seesNoneSigs(supportC, sigAccounts));
ok('Admin CAN review identity signals', await seesAllSigs(adminC, sigAccounts));

console.log('\n=== partner_order_items access (composite key) ===');
ok('anon cannot read partner order items', await seesNonePOI(anonClient, [poiPair]));
ok('customer cannot read partner order items', await seesNonePOI(custACl, [poiPair]));
ok('Manager cannot read partner order items', await seesNonePOI(mgrC, [poiPair]));
ok('production staff cannot read partner order items', await seesNonePOI(staffC, [poiPair]));
ok('Support cannot read partner order items', await seesNonePOI(supportC, [poiPair]));
ok('Admin CAN read partner order items', await seesAllPOI(adminC, [poiPair]));

console.log('\n=== writes denied for authenticated (incl. Admin) ===');
const tryIns = async (c, table, row) => { const { error } = await c.from(table).insert(row).select(); return !!error; };
const tryUpd = async (c, table, match, row) => { const { error } = await c.from(table).update(row).match(match).select(); return !!error; };
const tryDel = async (c, table, match) => { const { error } = await c.from(table).delete().match(match).select(); return !!error; };
ok('customer INSERT identity signals denied', await tryIns(custACl, 'customer_identity_signals', { account_id: accA, business_name: 'hax' }));
ok('customer UPDATE identity signals denied', await tryUpd(custACl, 'customer_identity_signals', { account_id: accA }, { business_name: 'hax' }));
ok('customer DELETE identity signals denied', await tryDel(custACl, 'customer_identity_signals', { account_id: accA }));
ok('Admin INSERT identity signals denied (writes via definer only)', await tryIns(adminC, 'customer_identity_signals', { account_id: accA, business_name: 'hax2' }));
ok('customer INSERT partner_order_items denied', await tryIns(custACl, 'partner_order_items', { partner_order_id: po.data.id, order_item_id: oi.data.id }));
ok('Admin INSERT partner_order_items denied', await tryIns(adminC, 'partner_order_items', { partner_order_id: po.data.id, order_item_id: oi.data.id }));
ok('customer UPDATE partner_order_items denied', await tryUpd(custACl, 'partner_order_items', { partner_order_id: po.data.id, order_item_id: oi.data.id }, { order_item_id: oi.data.id }));
ok('Admin DELETE partner_order_items denied', await tryDel(adminC, 'partner_order_items', { partner_order_id: po.data.id, order_item_id: oi.data.id }));

console.log('\n=== regression: signup definer (create_customer_account_at_signup) still writes signals ===');
const suEmail = mk('signup');
const { data: su } = await admin.auth.admin.createUser({ email: suEmail, password: 'TestPass123!', email_confirm: true });
const suRes = await svc.rpc('create_customer_account_at_signup', { p_user_id: su.user.id, p_company_name: TAG + ' Signup', p_user_email: suEmail });
ok('create_customer_account_at_signup (service definer) still works post-RLS', !suRes.error, suRes.error?.message);
if (!suRes.error) {
  // the RPC returns the new account id (uuid) — verify it wrote a signal via service
  const newAcct = typeof suRes.data === 'string' ? suRes.data : suRes.data?.account_id ?? suRes.data?.id;
  const chk = await svc.from('customer_identity_signals').select('account_id').eq('account_id', newAcct).maybeSingle();
  ok('signup definer wrote identity signal (server-side intact)', !!chk.data, JSON.stringify(chk.data));
  if (chk.data) {
    const suC = await asUser(suEmail);
    ok('new customer still cannot read its signal directly', await seesNoneSigs(suC, [newAcct]));
  }
}
// service can still read signals (BYPASSRLS)
const svcRead = await svc.from('customer_identity_signals').select('account_id').in('account_id', sigAccounts);
ok('service_role can still read identity signals (BYPASSRLS intact)', svcRead.data?.length === sigAccounts.length);

console.log('\n=== RESULT ===');
console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
