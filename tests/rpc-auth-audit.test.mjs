// RPC Authorization + Input Validation audit (PRP 001) — the denial/validation/
// idempotency matrix that is NOT already covered by quote-accept.test.mjs.
//
// quote-accept.test.mjs already proves: HTTP accept by the submitter, non-submitter
// 403, forged-actor accept_quote RPC denial, expiry (409), concurrent accept ->
// one order, and order/item immutability (0027/0028/0029). This file locks the
// remaining audited surface:
//   1. accept_quote: forged actor (not the submitter) via the service-only RPC -> 42501
//      and idempotency on repeat (direct RPC).
//   2. save_quote_draft: a non-assigned, non-admin manager -> 42501 (denied, no draft);
//      the assigned manager -> allowed (draft created).
//   3. save_quote_draft: malformed lines -> 22023 (negative price, qty<=0,
//      free_trial on a non-digitizing category, missing description).
//   4. save_quote_draft: two free_trial lines in one draft -> 22023 (one design per
//      draft). The one-time-welcome-per-business entitlement is covered by
//      welcome-trial.test.mjs.
//   5. resolve_signup_hold: an authenticated non-admin -> denied (body-guarded).
//   6. attach_artwork: an authenticated non-member cannot attach files to a request
//      in an account they are not a member of -> denied.
//
// Runs against the isolated test/dev Supabase project. No production changes.
// Direct-RPC (no HTTP) for the service-only invoker functions; authenticated clients
// for the functions that are executable by authenticated users.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing SUPABASE_URL / keys'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };
const isErrCode = (e, code) => !!e && e.code === code;
const isPermDenied = (e) => !!e && (e.code === '42501' || /permission denied/i.test(e.message || ''));
const isInvalid = (e) => !!e && e.code === '22023';

const TAG = 'AUDIT-' + Date.now().toString(36);
const PW = 'TestPass123!';
const mkEmail = (n) => `audit-${n}-${Date.now()}@example.com`;
async function mkUser(n) {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
}
const signInClient = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PW });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;
const uuid = () => '11111111-1111-4111-8111-111111111111';

// A quote_request in a pre-send, editable state, optionally assigned to a manager.
async function makeRequest(accId, submitterId, assignedManagerId, status = 'submitted') {
  const ref = TAG + '-R' + Math.random().toString(36).slice(2);
  const { data, error } = await admin.from('quote_requests').insert({
    account_id: accId, submitted_by_profile_id: submitterId, assigned_manager_profile_id: assignedManagerId,
    category: 'digitizing', status, contact_preference: 'email', reference: ref,
  }).select('id').single();
  if (error) throw new Error('makeRequest: ' + error.message);
  return data.id;
}

// A sent quote (admin prepares + sends) for accept_quote tests.
async function makeSentQuote(accId, submitterId, adminId) {
  const qr = await makeRequest(accId, submitterId, null, 'submitted');
  const header = { turnaround_text: '1 week' };
  const { error: pe } = await admin.rpc('save_quote_draft', {
    p_request_id: qr, p_actor: adminId,
    p_lines: [{ description: 'Digitize logo', quantity: 2, unit_price: 50, service_category: 'digitizing' }],
    p_header: header,
  });
  if (pe) throw new Error('prepare: ' + pe.message);
  const { data: q } = await admin.from('quotes').select('id').eq('quote_request_id', qr).single();
  const { data: v } = await admin.from('quote_versions').select('id, status, total').eq('quote_id', q.id).order('version_number', { ascending: false }).limit(1).single();
  await admin.from('quote_versions').update({ status: 'sent' }).eq('id', v.id);
  await admin.from('quote_requests').update({ status: 'quote_sent' }).eq('id', qr);
  return { qr, quoteId: q.id, v1: v.id, total: Number(v.total) };
}

const createdUsers = [], createdAccounts = [], createdRequests = [];
const cleanup = async () => {
  for (const aid of createdAccounts) {
    await admin.from('quote_requests').delete().eq('account_id', aid);
    await admin.from('customer_accounts').delete().eq('id', aid);
  }
  for (const uid of createdUsers) { await admin.auth.admin.deleteUser(uid).catch(() => {}); }
};

try {
  // ---- fixtures -------------------------------------------------------------
  const submitter = await mkUser('submitter'); createdUsers.push(submitter.id);
  const mgrAssigned = await mkUser('mgrAssigned'); createdUsers.push(mgrAssigned.id);
  const mgrOther = await mkUser('mgrOther'); createdUsers.push(mgrOther.id);
  const other = await mkUser('other'); createdUsers.push(other.id);
  const adminUser = await mkUser('admin'); createdUsers.push(adminUser.id);

  const adminRole = await roleId('admin');
  const mgrRole = await roleId('manager');
  await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: adminRole });
  await admin.from('user_role_assignments').insert({ profile_id: mgrAssigned.id, role_id: mgrRole });
  await admin.from('user_role_assignments').insert({ profile_id: mgrOther.id, role_id: mgrRole });

  const submitterClient = await signInClient(submitter.email);
  const acc = (await submitterClient.rpc('create_customer_account', { p_name: TAG + ' Acct' })).data;
  if (!acc) throw new Error('account create failed');
  createdAccounts.push(acc);
  // Fixture: verify the account (0084 gate requires status=verified; new
  // accounts start pending) via the admin principal before the accept_quote
  // assertions. Setup only - the gate itself is not weakened.
  const adminClient = await signInClient(adminUser.email);
  const vf = await adminClient.rpc('admin_set_business_verification', {
    p_account_id: acc, p_status: 'verified', p_reason: 'auth-audit fixture setup',
  });
  ok('audit fixture: account verified before accept_quote', !vf.error && vf.data?.status === 'verified', vf.error?.message ?? '');
  // mgrAssigned is the primary manager of the account.
  await admin.from('manager_client_assignments').insert({
    manager_profile_id: mgrAssigned.id, account_id: acc, assignment_type: 'primary',
    assigned_by: adminUser.id, status: 'active', ended_at: null,
  });

  // A pre-send request assigned to mgrAssigned (for save_quote_draft routing tests).
  const R = await makeRequest(acc, submitter.id, mgrAssigned.id); createdRequests.push(R);
  // A pre-send request for validation/welcome tests (assigned to mgrAssigned, but admin acts).
  const Rval = await makeRequest(acc, submitter.id, mgrAssigned.id); createdRequests.push(Rval);
  const Rval2 = await makeRequest(acc, submitter.id, mgrAssigned.id); createdRequests.push(Rval2);

  // A second account (acc3) for the one-time-welcome-per-business test.

  const sent = await makeSentQuote(acc, submitter.id, adminUser.id);

  console.log('\n=== RPC Authorization + Validation audit (PRP 001) ===');

  // 1. accept_quote: forged actor (not the submitter) via the service-only RPC -> 42501
  {
    const { error } = await admin.rpc('accept_quote', { p_request_id: sent.qr, p_actor: mgrOther.id });
    ok('accept_quote rejects a forged non-submitter actor (42501)', isErrCode(error, '42501'), error?.message);
  }
  // 1b. authenticated non-submitter cannot call the service-only accept_quote at all.
  {
    const otherClient = await signInClient(other.email);
    const { error } = await otherClient.rpc('accept_quote', { p_request_id: sent.qr, p_actor: submitter.id });
    ok('authenticated non-submitter cannot call accept_quote directly (service-only grant)',
      isPermDenied(error), error?.message);
  }
  // 1c. accept_quote idempotency (direct RPC, submitter actor).
  {
    const r1 = await admin.rpc('accept_quote', { p_request_id: sent.qr, p_actor: submitter.id });
    const r2 = await admin.rpc('accept_quote', { p_request_id: sent.qr, p_actor: submitter.id });
    ok('accept_quote first accept creates an order', !r1.error && !!r1.data?.order_id, r1.error?.message);
    ok('accept_quote retry is idempotent (same order, idempotent=true)',
      !r2.error && r2.data?.order_id === r1.data?.order_id && r2.data?.idempotent === true,
      JSON.stringify(r2.data));
    const { data: orders } = await admin.from('orders').select('id').eq('quote_id', sent.quoteId);
    ok('accept_quote created exactly ONE order on retry', (orders?.length ?? 0) === 1, 'count=' + (orders?.length ?? 0));
  }

  // 2. save_quote_draft: non-assigned, non-admin manager -> 42501 (no draft created)
  {
    const { error } = await admin.rpc('save_quote_draft', {
      p_request_id: R, p_actor: mgrOther.id,
      p_lines: [{ description: 'Sneaky line', quantity: 1, unit_price: 10, service_category: 'digitizing' }],
    });
    ok('save_quote_draft denies a non-assigned, non-admin manager (42501)', isErrCode(error, '42501'), error?.message);
    const { data: q } = await admin.from('quotes').select('id').eq('quote_request_id', R).maybeSingle();
    ok('save_quote_draft denial created no quote/draft for the request', !q, 'quote exists=' + !!q);
  }
  // 2b. save_quote_draft: the assigned manager -> allowed (draft created)
  {
    const { data, error } = await admin.rpc('save_quote_draft', {
      p_request_id: R, p_actor: mgrAssigned.id,
      p_lines: [{ description: 'Assigned-manager draft', quantity: 1, unit_price: 25, service_category: 'digitizing' }],
    });
    ok('save_quote_draft allows the assigned manager (draft created)', !error && !!data?.version_id, error?.message || JSON.stringify(data));
  }

  // 3. save_quote_draft: malformed lines -> 22023 (validation), admin actor so authz passes
  {
    const base = { description: 'Line', quantity: 1, unit_price: 10, service_category: 'digitizing' };
    const cases = [
      ['negative unit_price', { ...base, unit_price: -5 }],
      ['zero quantity', { ...base, quantity: 0 }],
      ['free_trial on a non-digitizing category', { ...base, pricing_mode: 'free_trial', service_category: 'patches', unit_price: 0 }],
      ['missing description', { ...base, description: '' }],
    ];
    for (const [label, line] of cases) {
      const { error } = await admin.rpc('save_quote_draft', {
        p_request_id: Rval, p_actor: adminUser.id, p_lines: [line],
      });
      ok(`save_quote_draft rejects malformed line (${label}) -> 22023`, isInvalid(error), error?.message);
    }
  }
  // 3b. two free_trial lines in one draft -> 22023 (one welcome per draft)
  {
    const { error } = await admin.rpc('save_quote_draft', {
      p_request_id: Rval2, p_actor: adminUser.id,
      p_lines: [
        { description: 'Free one', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' },
        { description: 'Free two', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' },
      ],
    });
    ok('save_quote_draft rejects two free_trial lines in one draft -> 22023', isInvalid(error), error?.message);
  }

  // 4. The one-time welcome per business is an entitlement rule, covered
  //    comprehensively by welcome-trial.test.mjs; 3b above proves the
  //    one-free-design-per-draft validation at the RPC level.

  // 5. resolve_signup_hold: an authenticated non-admin -> denied (body-guarded)
  {
    const mgrOtherClient = await signInClient(mgrOther.email);
    const { error } = await mgrOtherClient.rpc('resolve_signup_hold', {
      p_hold_id: uuid(), p_decision: 'approve', p_target_account_id: uuid(), p_note: '',
    });
    ok('resolve_signup_hold denies an authenticated non-admin', isPermDenied(error) || isErrCode(error, '42501'), error?.message);
  }

  // 6. attach_artwork: an authenticated non-member cannot attach to a request in an
  //    account they are not a member of -> denied.
  {
    // A file the caller owns, so the denial is attributable to account membership.
    const { data: file, error: fe } = await admin.from('stored_files')
      .insert({
        bucket: 'meridian-art', object_path: 'audit/' + TAG + '.png', purpose: 'artwork',
        parent_type: null, parent_id: null, visibility: 'customer',
        file_name: 'audit.png', mime_type: 'image/png', size_bytes: 1024,
        uploaded_by: other.id,
      })
      .select('id').single();
    if (fe) throw new Error('stored_files fixture: ' + fe.message);
    const otherClient = await signInClient(other.email);
    const { error } = await otherClient.rpc('attach_artwork', { p_file_ids: [file.id], p_quote_request_id: R });
    ok('attach_artwork denies an authenticated non-member (not a member of the account)', !!error, error?.message);
  }

  // 5b. resolve_signup_hold: an AUTHENTICATED ADMIN can resolve (proves the 0036
  //     no-arg is_admin() fix on the intended admin path — signup-hold only used service_role).
  {
    const uHold = await mkUser('holdheld'); createdUsers.push(uHold.id);
    const holdIns = await admin.from('customer_signup_holds').insert({
      user_id: uHold.id, business_name: 'Audit Hold ' + TAG, email_domain: 'audit.example.com',
      email_hash: 'audit-hash', reason: 'duplicate_business_name', status: 'pending',
    }).select('id').single();
    if (holdIns.error) throw new Error('hold fixture: ' + holdIns.error.message);
    const adminAuthClient = await signInClient(adminUser.email);
    const res = await adminAuthClient.rpc('resolve_signup_hold', {
      p_hold_id: holdIns.data.id, p_decision: 'approve_new',
    });
    ok('resolve_signup_hold allows an authenticated ADMIN (approve_new -> new) [0036 admin path]',
      !res.error && res.data === 'new', res.error?.message);
    const { data: h2 } = await admin.from('customer_signup_holds').select('status').eq('id', holdIns.data.id).single();
    ok('resolve admin: hold status = resolved_new', h2?.status === 'resolved_new', h2?.status);
    ok('resolve admin: held user now has an owner account',
      (await admin.from('customer_account_memberships').select('id').eq('profile_id', uHold.id).eq('role', 'owner')).data?.length === 1);
    // track the new account for cleanup, then drop the hold row
    const { data: owners } = await admin.from('customer_account_memberships').select('account_id').eq('profile_id', uHold.id).eq('role', 'owner');
    for (const a of owners ?? []) createdAccounts.push(a.account_id);
    try { await admin.from('customer_signup_holds').delete().eq('id', holdIns.data.id); } catch { /* best-effort cleanup */ }
  }

  // 6b. attach_artwork POSITIVE: a member of the account attaching their OWN file succeeds.
  {
    const { data: ownFile, error: fe2 } = await admin.from('stored_files')
      .insert({
        bucket: 'meridian-art', object_path: 'audit/' + TAG + '-own.png', purpose: 'artwork',
        parent_type: null, parent_id: null, visibility: 'customer',
        file_name: 'own.png', mime_type: 'image/png', size_bytes: 2048,
        uploaded_by: submitter.id,
      })
      .select('id').single();
    if (fe2) throw new Error('stored_files own fixture: ' + fe2.message);
    const { data: att, error: attErr } = await submitterClient.rpc('attach_artwork', {
      p_file_ids: [ownFile.id], p_quote_request_id: R,
    });
    ok('attach_artwork allows a member to attach their own file (success)', !attErr, attErr?.message);
    const { data: after } = await admin.from('stored_files').select('parent_id').eq('id', ownFile.id).single();
    ok('attach_artwork positive: file parent set to the request', after?.parent_id === R, JSON.stringify(after));
  }

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error('ERROR:', e.message);
  fail++;
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(1);
} finally {
  await cleanup();
}