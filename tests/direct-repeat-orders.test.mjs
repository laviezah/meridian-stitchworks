// Direct and Repeat Order coverage (Round 69):
//   * Direct requires explicit activation; a deactivated account is refused.
//   * Direct accepts null/0 unit prices by using the approved price arrangement,
//     rejects tampered prices, is idempotent, and is membership-scoped.
//   * Repeat copies the parent lines, requires the caller to be an active member
//     of the parent account, does not require direct-order activation, is
//     idempotent, rejects tampered prices, and is cross-account blocked.
// Requires: migrations 0090-0095 applied and the test Supabase project.
import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const TAG = 'DR-' + Date.now().toString(36);
const PW = 'TestPass123!';

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

const mkUser = async (n) => {
  const email = `${TAG}-${n}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
};
const signIn = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PW });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;
const orderCount = async (accountId) => {
  const { data } = await admin.from('orders').select('id').eq('account_id', accountId);
  return data?.length ?? 0;
};
const itemsFor = async (orderId) => {
  const { data } = await admin.from('order_items').select('id,quote_version_item_id,pricing_basis_id,description,quantity,unit_price,amount,pricing_mode,service_category').eq('order_id', orderId);
  return data ?? [];
};
const verifyAccount = async (accountId, adminUserId) => {
  const { error } = await admin.from('customer_business_verifications').upsert(
    { account_id: accountId, status: 'verified', decided_by: adminUserId, decided_at: new Date().toISOString() },
    { onConflict: 'account_id' },
  );
  if (error) throw new Error('verify account: ' + error.message);
};

// --- setup -----------------------------------------------------------------
const adminUser = await mkUser('admin');
await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: await roleId('admin') });
const adminClient = await signIn(adminUser.email);

const cust = await mkUser('cust');
const custClient = await signIn(cust.email);
const acc = (await custClient.rpc('create_customer_account', { p_name: TAG + ' Acct' })).data;
if (!acc) throw new Error('account create failed');
await verifyAccount(acc, adminUser.id);

const activation = await adminClient.rpc('set_direct_order_activation', {
  p_account_id: acc, p_enabled: true, p_reason: 'direct-repeat test',
});
if (activation.error) throw new Error('activate: ' + activation.error.message);
const price = await adminClient.rpc('set_customer_price_arrangement', {
  p_account_id: acc, p_service_category: 'digitizing', p_unit_price: 50, p_is_active: true, p_reason: 'direct-repeat test',
});
if (price.error) throw new Error('price: ' + price.error.message);

const items = [{ description: 'Digitize logo', service_category: 'digitizing', quantity: 2, unit_price: 50 }];
const itemsNull = [{ description: 'Digitize logo (null price)', service_category: 'digitizing', quantity: 2 }];
const itemsZero = [{ description: 'Digitize logo (zero price)', service_category: 'digitizing', quantity: 2, unit_price: 0 }];

// 1. Direct requires activation: deactivate, attempt, reactivate.
await adminClient.rpc('set_direct_order_activation', { p_account_id: acc, p_enabled: false, p_reason: 'test off' });
const disabled = await custClient.rpc('create_direct_order', { p_account_id: acc, p_items: items, p_idempotency_key: 'dr-disabled' });
ok('deactivated account cannot create a Direct order (22023, no order)',
  !!disabled.error && disabled.error.code === '22023' && /not enabled/i.test(disabled.error.message) && (await orderCount(acc)) === 0,
  disabled.error?.message || 'UNEXPECTED SUCCESS');
await adminClient.rpc('set_direct_order_activation', { p_account_id: acc, p_enabled: true, p_reason: 'test on' });

// 2. Explicit price, null price, and zero price all use the approved arrangement.
const explicit = await custClient.rpc('create_direct_order', { p_account_id: acc, p_items: items, p_idempotency_key: 'dr-explicit' });
ok('Direct order with explicit price succeeds',
  !explicit.error && explicit.data?.origin === 'direct' && Number(explicit.data?.total) === 100,
  explicit.error?.message || JSON.stringify(explicit.data));
const nullPrice = await custClient.rpc('create_direct_order', { p_account_id: acc, p_items: itemsNull, p_idempotency_key: 'dr-null' });
ok('Direct order with null unit price uses the approved arrangement',
  !nullPrice.error && Number(nullPrice.data?.total) === 100,
  nullPrice.error?.message || JSON.stringify(nullPrice.data));
const zeroPrice = await custClient.rpc('create_direct_order', { p_account_id: acc, p_items: itemsZero, p_idempotency_key: 'dr-zero' });
ok('Direct order with zero unit price uses the approved arrangement (not treated as tampered)',
  !zeroPrice.error && Number(zeroPrice.data?.total) === 100,
  zeroPrice.error?.message || JSON.stringify(zeroPrice.data));

// 3. Tampered price is rejected and creates no order.
const tampered = await custClient.rpc('create_direct_order', {
  p_account_id: acc,
  p_items: [{ ...items[0], unit_price: 1 }],
  p_idempotency_key: 'dr-tamper',
});
ok('tampered Direct price is rejected (22023, no order)',
  !!tampered.error && tampered.error.code === '22023' && /pricing arrangement/i.test(tampered.error.message) && (await orderCount(acc)) === 3,
  tampered.error?.message || 'UNEXPECTED SUCCESS');

// 4. Idempotent retry returns the same Order; no duplicate.
const retry = await custClient.rpc('create_direct_order', { p_account_id: acc, p_items: items, p_idempotency_key: 'dr-explicit' });
ok('Direct retry returns the same Order (idempotent, no duplicate)',
  !retry.error && retry.data?.order_id === explicit.data?.order_id && retry.data?.idempotent === true,
  JSON.stringify(retry.data));
ok('Direct idempotency left exactly ONE order for that key',
  (await admin.from('orders').select('id').eq('account_id', acc).eq('idempotency_key', 'dr-explicit')).data.length === 1,
  'count=' + (await admin.from('orders').select('id').eq('account_id', acc).eq('idempotency_key', 'dr-explicit')).data.length);

// 5. Membership scoping: a different customer cannot create a Direct order for this account.
const other = await mkUser('other');
const otherClient = await signIn(other.email);
const otherAcc = (await otherClient.rpc('create_customer_account', { p_name: TAG + ' Other' })).data;
const crossDirect = await otherClient.rpc('create_direct_order', { p_account_id: acc, p_items: items, p_idempotency_key: 'dr-cross' });
ok('cross-account Direct order is blocked (42501, no order)',
  !!crossDirect.error && crossDirect.error.code === '42501' && (await orderCount(acc)) === 3,
  crossDirect.error?.message || 'UNEXPECTED SUCCESS');

// 6. Repeat: null items copy the parent; requires parent-account membership; does not require direct activation.
const parent = (await admin.from('orders').select('id').eq('account_id', acc).eq('idempotency_key', 'dr-explicit').order('created_at', { ascending: false }).limit(1)).data?.[0];
await adminClient.rpc('set_direct_order_activation', { p_account_id: acc, p_enabled: false, p_reason: 'test repeat without activation' });
const repeat = await custClient.rpc('create_repeat_order', { p_parent_order_id: parent.id, p_items: null, p_idempotency_key: 'rep-1' });
  const { data: repRow } = repeat.data?.order_id
    ? await admin.from('orders').select('id,parent_order_id,origin,total').eq('id', repeat.data.order_id).single()
    : { data: null };
  ok('Repeat order succeeds with direct activation off and copies the parent lines',
    !repeat.error && repeat.data?.origin === 'repeat' && repRow?.parent_order_id === parent.id && Number(repRow?.total) === 100,
    repeat.error?.message || JSON.stringify({ response: repeat.data, row: repRow }));
const repItems = await itemsFor(repeat.data?.order_id);
ok('Repeat order line matches the parent line (pricing basis preserved)',
  repItems.length === 1 && repItems[0]?.description === items[0].description && Number(repItems[0]?.amount) === 100,
  JSON.stringify(repItems));
const repRetry = await custClient.rpc('create_repeat_order', { p_parent_order_id: parent.id, p_items: null, p_idempotency_key: 'rep-1' });
ok('Repeat retry returns the same Order (idempotent, no duplicate)',
  !repRetry.error && repRetry.data?.order_id === repeat.data?.order_id && repRetry.data?.idempotent === true,
  JSON.stringify(repRetry.data));
const repTampered = await custClient.rpc('create_repeat_order', {
  p_parent_order_id: parent.id,
  p_items: [{ ...items[0], unit_price: 1 }],
  p_idempotency_key: 'rep-tamper',
});
ok('tampered Repeat price is rejected (22023, no order)',
  !!repTampered.error && repTampered.error.code === '22023' && (await orderCount(acc)) === 4,
  repTampered.error?.message || 'UNEXPECTED SUCCESS');
const crossRepeat = await otherClient.rpc('create_repeat_order', { p_parent_order_id: parent.id, p_items: null, p_idempotency_key: 'rep-cross' });
ok('cross-account Repeat is blocked (42501, no order)',
  !!crossRepeat.error && crossRepeat.error.code === '42501' && (await orderCount(acc)) === 4,
  crossRepeat.error?.message || 'UNEXPECTED SUCCESS');

// 7. Customer-to-customer Order isolation (RLS): the other customer cannot read the parent.
const otherView = await otherClient.from('orders').select('id').eq('id', parent.id);
ok('other customer cannot read the account Order via RLS',
  !otherView.error && (otherView.data ?? []).length === 0,
  JSON.stringify(otherView.data));

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);