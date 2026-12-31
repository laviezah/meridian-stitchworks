// Phase 2.3: Admin verification workspace, queue API authorization and
// legacy-inventory data behaviour.
//
// Starts the built test server, creates test Admin/Manager/Customer accounts
// with known test passwords, and exercises the API and page. Cleans up the
// created users/accounts where the schema allows.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { spawn } from 'node:child_process';

const URL = process.env.SUPABASE_URL;
const SVC = process.env.SUPABASE_SECRET_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!URL || !SVC || !ANON) {
  console.error('Missing Supabase test credentials');
  process.exit(2);
}

const PORT = 4327;
const BASE = `http://127.0.0.1:${PORT}`;
const PW = 'TestPass123!';
const TAG = 'V23-' + Date.now();
const mkEmail = (n) => `v23-${n}-${Date.now()}@example.com`;

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
await db.connect();

let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('PASS', name)) : (fail++, console.log('FAIL', name, extra)));

const mkUser = async (n, kind) => {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  if (kind === 'staff') {
    await db.query(
      "insert into public.profiles (id, identity_kind, full_name, email) values ($1,'staff',$2,$3) on conflict (id) do update set email=excluded.email",
      [data.user.id, n, email]
    );
  }
  return { id: data.user.id, email };
};

const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;

const assignRole = async (profileId, key, grantedBy) => {
  const role = await roleId(key);
  await db.query(
    'insert into public.user_role_assignments (profile_id, role_id, granted_by, granted_at) values ($1,$2,$3,now()) on conflict do nothing',
    [profileId, role, grantedBy]
  );
};

const login = async (email) => {
  const r = await fetch(`${BASE}/api/auth/login/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PW }),
  });
  if (!r.ok) throw new Error('login failed ' + email + ' ' + r.status);
  const cookies = r.headers.getSetCookie?.() ?? [];
  return cookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
};

const api = async (path, { method = 'GET', body, cookie } = {}) => {
  const u = path.includes('?') ? path : path.endsWith('/') ? path : path + '/';
  const res = await fetch(`${BASE}${u}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, body: json, location: res.headers.get('location') };
};

const runAs = async (uid, sql, params = []) => {
  await db.query('begin');
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: 'authenticated' })]);
  await db.query('set local role authenticated');
  try {
    const r = await db.query(sql, params);
    await db.query('commit');
    return r;
  } catch (e) {
    await db.query('rollback').catch(() => {});
    return { err: e.message };
  }
};

const createdUsers = [];
const createdAccounts = [];

const server = spawn('node', ['dist/server/entry.mjs'], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});

const waitForServer = async (t = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < t) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
};

try {
  if (!(await waitForServer())) throw new Error('server did not start');

  const adminUser = await mkUser('admin', 'staff');
  createdUsers.push(adminUser.id);
  await assignRole(adminUser.id, 'admin', adminUser.id);

  const manager = await mkUser('manager', 'staff');
  createdUsers.push(manager.id);
  await assignRole(manager.id, 'manager', adminUser.id);

  const customer = await mkUser('customer', 'customer');
  createdUsers.push(customer.id);

  const second = await mkUser('customer2', 'customer');
  createdUsers.push(second.id);

  const { data: accountId, error: accErr } = await admin.rpc('create_customer_account_at_signup', {
    p_user_id: customer.id,
    p_company_name: 'V23 Co ' + TAG,
    p_user_email: customer.email,
    p_full_name: 'V23 Customer',
  });
  if (accErr) throw new Error('account1: ' + accErr.message);
  createdAccounts.push(accountId);

  const { data: account2, error: acc2Err } = await admin.rpc('create_customer_account_at_signup', {
    p_user_id: second.id,
    p_company_name: 'V23 Co2 ' + TAG,
    p_user_email: second.email,
    p_full_name: 'V23 Customer Two',
  });
  if (acc2Err) throw new Error('account2: ' + acc2Err.message);
  createdAccounts.push(account2);

  const adminCookie = await login(adminUser.email);
  const managerCookie = await login(manager.email);
  const customerCookie = await login(customer.email);

  const roleTarget = await mkUser('role-target', 'staff');
  createdUsers.push(roleTarget.id);
  const roleGrant = await api('/api/admin/assign-role', {
    method: 'POST', cookie: adminCookie,
    body: { profileId: roleTarget.id, roleKey: 'leader' },
  });
  ok('Admin can grant one primary role to a separate staff identity', roleGrant.status === 201, String(roleGrant.status));
  const roleConflict = await api('/api/admin/assign-role', {
    method: 'POST', cookie: adminCookie,
    body: { profileId: roleTarget.id, roleKey: 'manager' },
  });
  ok('Admin cannot add a second active role', roleConflict.status === 409, String(roleConflict.status));
  const roleRevoke = await api('/api/admin/assign-role', {
    method: 'POST', cookie: adminCookie,
    body: { profileId: roleTarget.id, roleKey: 'leader', revoke: true },
  });
  ok('Admin can revoke a different staff identity primary role', roleRevoke.status === 200, String(roleRevoke.status));
  const roleAfterRevocation = await admin.from('user_role_assignments')
    .select('id,revoked_at,system_roles!inner(key)')
    .eq('profile_id', roleTarget.id)
    .order('granted_at', { ascending: true });
  ok('Role change preserves the revoked assignment history', !roleAfterRevocation.error &&
    roleAfterRevocation.data?.length === 1 && !!roleAfterRevocation.data[0].revoked_at);
  const secondCookie = await login(second.email);

  const selfGrant = await api('/api/admin/assign-role', {
    method: 'POST', cookie: adminCookie,
    body: { profileId: adminUser.id, roleKey: 'manager' },
  });
  ok('Admin cannot grant a second role to their own identity', selfGrant.status === 409, String(selfGrant.status));
  const selfRevoke = await api('/api/admin/assign-role', {
    method: 'POST', cookie: adminCookie,
    body: { profileId: adminUser.id, roleKey: 'admin', revoke: true },
  });
  ok('Admin cannot revoke their own primary role', selfRevoke.status === 409, String(selfRevoke.status));

  // Queue authorization and contents.
  const queue = await api('/api/admin/business-verification?status=all', { cookie: adminCookie });
  ok('admin can read the review queue', queue.status === 200, JSON.stringify(queue.body?.error));
  const item = (queue.body?.queue ?? []).find((r) => r.account_id === accountId);
  ok('pending account appears in the queue', !!item && item.verification_status === 'pending', JSON.stringify(item?.verification_status));
  ok('queue includes event history shape', Array.isArray(item?.events), 'missing events');

  const managerQueue = await api('/api/admin/business-verification', { cookie: managerCookie });
  ok('manager cannot read the review queue', managerQueue.status === 403, String(managerQueue.status));

  const anonQueue = await api('/api/admin/business-verification');
  ok('anonymous cannot read the review queue', anonQueue.status === 401 || anonQueue.status === 403, String(anonQueue.status));

  const filtered = await api('/api/admin/business-verification?status=verified&provenance=test_created', { cookie: adminCookie });
  ok('queue filters apply (status/provenance)', filtered.status === 200 && (filtered.body.queue ?? []).every((r) => r.verification_status === 'verified' && r.provenance === 'test_created'), JSON.stringify(filtered.body?.meta?.filters));

  // Admin decision preserves actor/timestamp and writes history.
  const verify = await api('/api/admin/business-verification', {
    method: 'POST',
    cookie: adminCookie,
    body: { account_id: accountId, status: 'verified', reason: 'phase23 admin review' },
  });
  ok('admin can verify a business', verify.status === 200, JSON.stringify(verify.body?.error));

  const after = await api('/api/admin/business-verification?status=all', { cookie: adminCookie });
  const verifiedItem = (after.body?.queue ?? []).find((r) => r.account_id === accountId);
  ok('queue reflects the decision', verifiedItem?.verification_status === 'verified', JSON.stringify(verifiedItem?.verification_status));
  const adminEvent = (verifiedItem?.events ?? []).find((e) => e.source === 'admin' && e.to_status === 'verified');
  ok('decision records the Admin actor', adminEvent?.actor_profile_id === adminUser.id, JSON.stringify(adminEvent?.actor_profile_id));
  ok('decision records a timestamp', !!adminEvent?.created_at, 'missing created_at');

  // Manager cannot approve through the API; unauthorized cannot either.
  const managerPost = await api('/api/admin/business-verification', {
    method: 'POST',
    cookie: managerCookie,
    body: { account_id: account2, status: 'verified', reason: 'manager attempt' },
  });
  ok('manager cannot approve business identity', managerPost.status === 403, String(managerPost.status));
  const anonPost = await api('/api/admin/business-verification', {
    method: 'POST',
    body: { account_id: account2, status: 'verified', reason: 'anon attempt' },
  });
  ok('anonymous cannot approve business identity', anonPost.status === 401 || anonPost.status === 403, String(anonPost.status));

  // Customer cannot self-verify through the RPC.
  const self = await runAs(customer.id, "select public.admin_set_business_verification($1,'verified','self') as v", [accountId]);
  ok('customer cannot self-verify', !!self.err && /admin access required/i.test(self.err), self.err ?? 'ALLOWED');

  // Customers cannot read another account's row or internal notes.
  const other = await runAs(customer.id, 'select status from public.customer_business_verifications where account_id=$1', [account2]);
  ok('customer cannot read another account verification', (other.rows ?? []).length === 0, JSON.stringify(other.rows));
  const notes = await runAs(customer.id, 'select notes from public.customer_business_verifications where account_id=$1', [accountId]);
  ok('customer cannot read internal notes', !!notes.err && /permission denied/i.test(notes.err), notes.err ?? 'READ');

  // Material company-name change requests review and preserves history.
  const rename = await runAs(
    customer.id,
    "select public.customer_update_business_profile($1, 'V23 Renamed ' || $2, '111', '1 Test St') as v",
    [accountId, TAG]
  );
  ok('company-name change requests review', !rename.err, rename.err ?? JSON.stringify(rename.rows));
  const renamed = await api('/api/admin/business-verification?status=all', { cookie: adminCookie });
  const renamedItem = (renamed.body?.queue ?? []).find((r) => r.account_id === accountId);
  ok('renamed account is pending in the queue', renamedItem?.verification_status === 'pending', JSON.stringify(renamedItem?.verification_status));
  const material = (renamedItem?.events ?? []).find((e) => e.source === 'material_change' && e.from_status === 'verified');
  ok('material change history preserves prior decision', !!material && material.to_status === 'pending', JSON.stringify(material));

  // Contact-only change does not re-verify.
  const { data: account3, error: acc3Err } = await admin.rpc('create_customer_account_at_signup', {
    p_user_id: second.id,
    p_company_name: 'V23 Co3 ' + TAG,
    p_user_email: second.email,
    p_full_name: 'V23 Customer Three',
  });
  if (acc3Err) throw new Error('account3: ' + acc3Err.message);
  createdAccounts.push(account3);
  const verify3 = await api('/api/admin/business-verification', {
    method: 'POST',
    cookie: adminCookie,
    body: { account_id: account3, status: 'verified', reason: 'phase23 contact seed' },
  });
  ok('third account verified for contact test', verify3.status === 200, JSON.stringify(verify3.body?.error));
  const seed3 = await api('/api/admin/business-verification?status=all', { cookie: adminCookie });
  const seed3Item = (seed3.body?.queue ?? []).find((r) => r.account_id === account3);
  const phone = await runAs(
    second.id,
    "select public.customer_update_business_profile($1, $2, '222', '2 Test St') as v",
    [account3, seed3Item?.business_name ?? 'V23 Co3 ' + TAG]
  );
  ok('phone/address update does not re-verify', !phone.err, phone.err ?? JSON.stringify(phone.rows));
  const afterPhone = await api('/api/admin/business-verification?status=all', { cookie: adminCookie });
  const phoneItem = (afterPhone.body?.queue ?? []).find((r) => r.account_id === account3);
  ok('verified stays verified after contact update', phoneItem?.verification_status === 'verified', JSON.stringify(phoneItem?.verification_status));
  const contactEvent = (phoneItem?.events ?? []).find((e) => e.source === 'contact_update');
  ok('contact update recorded without status change', !!contactEvent && contactEvent.from_status === contactEvent.to_status, JSON.stringify(contactEvent));

  // Admin home renders the live dashboard and reuses existing management pages.
  const adminHome = await fetch(BASE + '/admin/', {
    headers: { cookie: adminCookie },
    redirect: 'manual',
  });
  const adminHomeHtml = await adminHome.text();
  ok('Admin overview loads for Admin', adminHome.status === 200, String(adminHome.status));
  ok(
    'Admin overview links existing client and verification workspaces',
    adminHomeHtml.includes('/admin/clients/') && adminHomeHtml.includes('/admin/business-verifications/'),
    'missing existing-workspace links',
  );
  ok(
    'Admin overview provides live metrics and loading/error status regions',
    adminHomeHtml.includes('metric-clients') && adminHomeHtml.includes('metric-unassigned') &&
      adminHomeHtml.includes('metric-managers') && adminHomeHtml.includes('metric-verification') &&
      adminHomeHtml.includes('overview-status'),
    'dashboard regions missing',
  );

  const managerHome = await fetch(BASE + '/admin/', {
    headers: { cookie: managerCookie },
    redirect: 'manual',
  });
  ok('Manager cannot open Admin overview', managerHome.status === 302 || managerHome.status === 403, String(managerHome.status));

  const anonymousHome = await fetch(BASE + '/admin/', { redirect: 'manual' });
  ok('anonymous user cannot open Admin overview', anonymousHome.status === 302 || anonymousHome.status === 401 || anonymousHome.status === 403, String(anonymousHome.status));

  // Staff directory uses the existing profiles, staff_profiles and trusted role records.
  const staffDirectory = await api('/api/admin/staff/?page_size=50&q=' + encodeURIComponent(adminUser.email), { cookie: adminCookie });
  ok('Admin can read the staff directory', staffDirectory.status === 200, JSON.stringify(staffDirectory.body?.error));
  ok('Staff directory returns paged rows and review metadata', Array.isArray(staffDirectory.body?.staff) &&
    typeof staffDirectory.body?.meta?.total === 'number' && typeof staffDirectory.body?.meta?.multiple_roles === 'number' &&
    typeof staffDirectory.body?.meta?.missing_staff_profile === 'number');
  const adminRow = (staffDirectory.body?.staff ?? []).find((row) => row.profile_id === adminUser.id);
  ok('Directory resolves the signed-in Admin from trusted role rows', !!adminRow && adminRow.active_roles.some((role) => role.key === 'admin'));

  const staffPage = await fetch(BASE + '/admin/staff/', { headers: { cookie: adminCookie }, redirect: 'manual' });
  const staffPageHtml = await staffPage.text();
  ok('Admin staff directory page loads for Admin', staffPage.status === 200, String(staffPage.status));
  ok('Staff directory page exposes review flags and primary-role filters', staffPageHtml.includes('Multiple active roles') &&
    staffPageHtml.includes('Primary role') && staffPageHtml.includes('staff-review-filter'));

  const managerStaffApi = await api('/api/admin/staff/', { cookie: managerCookie });
  ok('Manager cannot read the staff directory API', managerStaffApi.status === 403, String(managerStaffApi.status));
  const anonymousStaffApi = await api('/api/admin/staff/');
  ok('Anonymous user cannot read the staff directory API', anonymousStaffApi.status === 403, String(anonymousStaffApi.status));
  const managerStaffPage = await fetch(BASE + '/admin/staff/', { headers: { cookie: managerCookie }, redirect: 'manual' });
  ok('Manager cannot open the staff directory page', managerStaffPage.status === 302 || managerStaffPage.status === 403, String(managerStaffPage.status));

  // Existing Admin verification page access remains unchanged.
  const pageAdmin = await api('/admin/business-verifications/', { cookie: adminCookie });
  ok('admin page loads for Admin', pageAdmin.status === 200, String(pageAdmin.status));
  const pageManager = await api('/admin/business-verifications/', { cookie: managerCookie });
  ok('manager page is denied/redirects', pageManager.status === 302 || pageManager.status === 403, String(pageManager.status));
  const pageAnon = await api('/admin/business-verifications/');
  ok('anonymous page is redirected', pageAnon.status === 302 || pageAnon.status === 401 || pageAnon.status === 403, String(pageAnon.status));
} finally {
  server.kill();
  for (const uid of createdUsers.reverse()) {
    await admin.auth.admin.deleteUser(uid).catch(() => {});
  }
  for (const acc of createdAccounts.reverse()) {
    await db.query('delete from public.customer_accounts where id=$1', [acc]).catch(() => {});
  }
  await db.end().catch(() => {});
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);