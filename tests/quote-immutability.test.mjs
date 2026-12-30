// Quote Version Immutability (Part 5) — proves that authenticated users cannot
// modify SENT or ACCEPTED quote versions or their line items (including direct
// database operations), while DRAFT versions remain editable by the assigned
// manager, and that revisions create a new version and supersede the prior SENT
// version. Uses the real definer RPCs (save_quote_draft / accept_quote) for setup
// and direct Supabase writes for the attack attempts. Denials are verified by
// re-reading the row/field (RLS can deny an UPDATE by affecting 0 rows without an
// error), not just by error presence.
//
// Requires: migration 0025 applied, .env.local Supabase keys, test DB.
import './lib/env.mjs';

const { createClient } = await import('@supabase/supabase-js');
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const TAG = 'IMM-' + Date.now().toString(36);
const PW = 'TestPass123!';

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

const mkEmail = (n) => `imm-${n}-${Date.now()}@example.com`;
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

async function prepareDraft(qrId, actorId, lines, header = {}) {
  const { data, error } = await admin.rpc('save_quote_draft', {
    p_request_id: qrId, p_actor: actorId, p_lines: lines, p_header: header,
  });
  if (error) throw new Error('save_quote_draft: ' + error.message);
  return data;
}
async function currentVersion(qrId) {
  const { data: q } = await admin.from('quotes').select('id').eq('quote_request_id', qrId).maybeSingle();
  if (!q) return null;
  const { data: v } = await admin.from('quote_versions').select('id, version_number, status, total')
    .eq('quote_id', q.id).order('version_number', { ascending: false }).limit(1).single();
  return v;
}
async function sendVersion(qrId, verId) {
  const { error: ue } = await admin.from('quote_versions').update({ status: 'sent' }).eq('id', verId);
  if (ue) throw new Error('send version: ' + ue.message);
  const { error: qre } = await admin.from('quote_requests').update({ status: 'quote_sent' }).eq('id', qrId);
  if (qre) throw new Error('send request: ' + qre.message);
}
async function itemsOf(verId) {
  const { data } = await admin.from('quote_version_items').select('id, unit_price').eq('quote_version_id', verId);
  return data ?? [];
}
// submit a quote request (service) so the trigger assigns the primary manager
async function submitRequest(accId, custId, ref) {
  const { data, error } = await admin.from('quote_requests').insert({
    account_id: accId, submitted_by_profile_id: custId, category: 'digitizing',
    status: 'submitted', contact_preference: 'email', reference: ref,
  }).select('id').single();
  if (error) throw new Error('submit: ' + error.message);
  return data.id;
}

// Attempt a write and prove the target value is UNCHANGED (or the write errored /
// affected 0 rows). Works for RLS (0 rows, no error) and trigger (error) denials.
async function stillUnchanged(label, write, readValue, expected) {
  const r = await write;
  let val;
  try { val = await readValue(); } catch (e) { val = 'ERR:' + e.message; }
  const blocked = !!r.error
    || (r.data && Array.isArray(r.data) && r.data.length === 0)
    || val === expected;
  ok(label, blocked, `writeErr=${r.error?.message || 'none'} writeData=${JSON.stringify(r.data)} readVal=${JSON.stringify(val)} expected=${JSON.stringify(expected)}`);
}

const setup = async () => {
  const cust = await mkUser('cust');
  const mgr = await mkUser('mgr');
  const mgrRole = await roleId('manager');
  await admin.from('user_role_assignments').insert({ profile_id: mgr.id, role_id: mgrRole });

  const custClient = await signInClient(cust.email);
  const acc = (await custClient.rpc('create_customer_account', { p_name: TAG + ' Acct' })).data;
  if (!acc) throw new Error('account create failed');

  await admin.from('manager_client_assignments').insert({
    manager_profile_id: mgr.id, account_id: acc, assignment_type: 'primary',
    assigned_by: cust.id, status: 'active', ended_at: null,
  });
  // Fixture: verify the account (0084 gate requires status=verified; new
  // accounts start pending) via an admin principal before the accept_quote
  // assertion. Setup only - the gate itself is not weakened.
  const adminUser = await mkUser('admin');
  const adminRole = await roleId('admin');
  await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: adminRole });
  const adminClient = await signInClient(adminUser.email);
  const vf = await adminClient.rpc('admin_set_business_verification', {
    p_account_id: acc, p_status: 'verified', p_reason: 'immutability fixture setup',
  });
  if (vf.error) throw new Error('verify fixture: ' + vf.error.message);
  return { cust, mgr, acc, custClient, adminUser };
};

const cleanup = async (ctx) => {
  try {
    if (ctx?.acc) {
      const { data: qs } = await admin.from('quote_requests').select('id').eq('account_id', ctx.acc);
      if (qs?.length) await admin.from('quote_requests').delete().in('id', qs.map(q => q.id));
      await admin.from('customer_accounts').delete().eq('id', ctx.acc);
    }
    if (ctx?.cust) await admin.auth.admin.deleteUser(ctx.cust).catch(() => {});
    if (ctx?.mgr) await admin.auth.admin.deleteUser(ctx.mgr).catch(() => {});
  } catch (e) { console.error('cleanup warn:', e.message); }
};

try {
  const { cust, mgr, acc, custClient } = await setup();
  const mgrClient = await signInClient(mgr.email); // authenticated principal = assigned manager
  console.log('\n=== Quote Version Immutability (Part 5) ===');

  // ---------- Quote 1: prepare v1, send, attack SENT, accept, attack ACCEPTED ----------
  const qr = await submitRequest(acc, cust.id, TAG + '-q1');
  await prepareDraft(qr, mgr.id, [
    { description: 'Digitize logo', quantity: 1, unit_price: 100, service_category: 'digitizing' },
  ], { turnaround_text: '1 week' });
  const v1 = await currentVersion(qr);
  ok('draft v1 prepared (total 100)', v1 && v1.status === 'draft' && Number(v1.total) === 100, JSON.stringify(v1));
  await sendVersion(qr, v1.id);
  ok('v1 sent (draft -> sent)', (await currentVersion(qr)).status === 'sent');
  const items1 = await itemsOf(v1.id);
  const origTotal = Number(v1.total);
  const origStatus = v1.status;

  // A. SENT immutable for authenticated MANAGER (direct DB ops; verify unchanged)
  await stillUnchanged('MGR cannot UPDATE SENT commercial total (RLS + trigger)',
    mgrClient.from('quote_versions').update({ total: 1, subtotal: 1 }).eq('id', v1.id).select('id'),
    async () => (await admin.from('quote_versions').select('total').eq('id', v1.id).single()).data.total,
    origTotal);
  await stillUnchanged('MGR cannot flip SENT -> accepted directly (RLS; bypasses accept/order)',
    mgrClient.from('quote_versions').update({ status: 'accepted' }).eq('id', v1.id).select('id'),
    async () => (await admin.from('quote_versions').select('status').eq('id', v1.id).single()).data.status,
    origStatus);
  if (items1[0]) {
    await stillUnchanged('MGR cannot UPDATE line item on SENT version (RLS + trigger)',
      mgrClient.from('quote_version_items').update({ unit_price: 0.01 }).eq('id', items1[0].id).select('id'),
      async () => (await admin.from('quote_version_items').select('unit_price').eq('id', items1[0].id).single()).data.unit_price,
      Number(items1[0].unit_price));
    await stillUnchanged('MGR cannot DELETE line item on SENT version (RLS)',
      mgrClient.from('quote_version_items').delete().eq('id', items1[0].id).select('id'),
      async () => (await admin.from('quote_version_items').select('id').eq('id', items1[0].id).maybeSingle()).data ? 'exists' : 'gone',
      'exists');
  }
  // MGR cannot INSERT a line item on SENT
  await stillUnchanged('MGR cannot INSERT line item on SENT version (RLS + trigger)',
    mgrClient.from('quote_version_items').insert({ quote_version_id: v1.id, line_number: 99, description: 'injected', quantity: 1, unit_price: 1 }).select('id'),
    async () => (await admin.from('quote_version_items').select('id').eq('quote_version_id', v1.id)).data.length,
    items1.length);

  // A2. SENT immutable via SERVICE (defence: TRIGGER, not just RLS)
  await stillUnchanged('SERVICE direct UPDATE of SENT commercial blocked by TRIGGER',
    admin.from('quote_versions').update({ total: 424242, subtotal: 424242 }).eq('id', v1.id).select('id'),
    async () => (await admin.from('quote_versions').select('total').eq('id', v1.id).single()).data.total,
    origTotal);
  await stillUnchanged('SERVICE direct INSERT of line item on SENT blocked by TRIGGER',
    admin.from('quote_version_items').insert({ quote_version_id: v1.id, line_number: 100, description: 'injected-svc', quantity: 1, unit_price: 1 }).select('id'),
    async () => (await admin.from('quote_version_items').select('id').eq('quote_version_id', v1.id)).data.length,
    items1.length);

  // C. ACCEPT via the normal definer path (must still work + create order)
  const accRes = await admin.rpc('accept_quote', { p_request_id: qr, p_actor: cust.id });
  ok('accept_quote via normal path succeeds (sent->accepted + order)',
    !accRes.error && !!accRes.data?.order_id, accRes.error?.message || JSON.stringify(accRes.data));
  const v1after = await currentVersion(qr);
  ok('v1 is now ACCEPTED', v1after?.status === 'accepted', v1after?.status);
  const orderCheck = await admin.from('orders').select('id').eq('quote_version_id', v1.id).maybeSingle();
  ok('order created from accepted version', !!orderCheck.data, 'no order');

  // C. ACCEPTED immutable for authenticated MANAGER
  await stillUnchanged('MGR cannot UPDATE ACCEPTED commercial total (trigger immutable)',
    mgrClient.from('quote_versions').update({ total: 7, subtotal: 7 }).eq('id', v1.id).select('id'),
    async () => (await admin.from('quote_versions').select('total').eq('id', v1.id).single()).data.total,
    origTotal);
  await stillUnchanged('MGR cannot change ACCEPTED status (trigger immutable)',
    mgrClient.from('quote_versions').update({ status: 'declined' }).eq('id', v1.id).select('id'),
    async () => (await admin.from('quote_versions').select('status').eq('id', v1.id).single()).data.status,
    'accepted');
  if (items1[0]) {
    await stillUnchanged('MGR cannot UPDATE line item on ACCEPTED version (trigger)',
      mgrClient.from('quote_version_items').update({ unit_price: 0.01 }).eq('id', items1[0].id).select('id'),
      async () => (await admin.from('quote_version_items').select('unit_price').eq('id', items1[0].id).single()).data.unit_price,
      Number(items1[0].unit_price));
    await stillUnchanged('MGR cannot DELETE line item on ACCEPTED version (trigger)',
      mgrClient.from('quote_version_items').delete().eq('id', items1[0].id).select('id'),
      async () => (await admin.from('quote_version_items').select('id').eq('id', items1[0].id).maybeSingle()).data ? 'exists' : 'gone',
      'exists');
  }
  await stillUnchanged('SERVICE direct UPDATE of ACCEPTED commercial blocked by TRIGGER',
    admin.from('quote_versions').update({ total: 999 }).eq('id', v1.id).select('id'),
    async () => (await admin.from('quote_versions').select('total').eq('id', v1.id).single()).data.total,
    origTotal);
  await stillUnchanged('SERVICE direct INSERT of line item on ACCEPTED blocked by TRIGGER',
    admin.from('quote_version_items').insert({ quote_version_id: v1.id, line_number: 101, description: 'injected-acd', quantity: 1, unit_price: 1 }).select('id'),
    async () => (await admin.from('quote_version_items').select('id').eq('quote_version_id', v1.id)).data.length,
    items1.length);

  // ---------- Quote 2: DRAFT still editable by the assigned MANAGER ----------
  const qr3 = await submitRequest(acc, cust.id, TAG + '-q3');
  await prepareDraft(qr3, mgr.id, [
    { description: 'Draft editable', quantity: 1, unit_price: 200, service_category: 'digitizing' },
  ]);
  const dv = await currentVersion(qr3);
  ok('draft v1 prepared on qr3 (total 200)', dv?.status === 'draft' && Number(dv.total) === 200, JSON.stringify(dv));
  const mgrUpdDraft = await mgrClient.from('quote_versions').update({ total: 250, subtotal: 250 }).eq('id', dv.id).select('id');
  const draftTotal = (await admin.from('quote_versions').select('total').eq('id', dv.id).single()).data.total;
  ok('MGR can UPDATE DRAFT totals (draft editable, changed to 250)',
    !mgrUpdDraft.error && Number(draftTotal) === 250, `err=${mgrUpdDraft.error?.message} total=${draftTotal}`);
  const mgrInsDraftItem = await mgrClient.from('quote_version_items').insert({
    quote_version_id: dv.id, line_number: 50, description: 'draft extra', quantity: 1, unit_price: 5, amount: 5, service_category: 'digitizing',
  }).select('id');
  const draftCount = (await admin.from('quote_version_items').select('id').eq('quote_version_id', dv.id)).data.length;
  ok('MGR can INSERT line item on DRAFT (draft editable, count=' + draftCount + ')',
    !mgrInsDraftItem.error && draftCount === 2, mgrInsDraftItem.error?.message || 'count!=2');

  // ---------- Quote 4: revision supersede (fresh, sent -> new draft supersedes sent) ----------
  const qr4 = await submitRequest(acc, cust.id, TAG + '-q4');
  await prepareDraft(qr4, mgr.id, [{ description: 'First send', quantity: 1, unit_price: 30, service_category: 'digitizing' }]);
  const v1b = await currentVersion(qr4);
  await sendVersion(qr4, v1b.id);
  // customer requests a revision -> request returns to review (draft-able), then manager revises
  await admin.from('quote_requests').update({ status: 'under_review' }).eq('id', qr4);
  await prepareDraft(qr4, mgr.id, [{ description: 'Revision send', quantity: 1, unit_price: 40, service_category: 'digitizing' }]);
  const v2b = await currentVersion(qr4);
  const v1bStatus = (await admin.from('quote_versions').select('status').eq('id', v1b.id).single()).data.status;
  ok('revision supersedes prior SENT version (v1b -> superseded)', v1bStatus === 'superseded', v1bStatus);
  ok('new revision is a DRAFT (v2b)', v2b?.status === 'draft', v2b?.status);
  await stillUnchanged('SUPERSEDED version commercial frozen (TRIGGER, service)',
    admin.from('quote_versions').update({ total: 5 }).eq('id', v1b.id).select('id'),
    async () => (await admin.from('quote_versions').select('total').eq('id', v1b.id).single()).data.total,
    Number((await admin.from('quote_versions').select('total').eq('id', v1b.id).single()).data.total));

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error('ERROR:', e.message);
  process.exit(1);
} finally {
  try {
    const { data: accs } = await admin.from('customer_accounts').select('id').like('name', TAG + '%');
    if (accs?.length) {
      await admin.from('quote_requests').delete().in('account_id', accs.map(a => a.id));
      await admin.from('customer_accounts').delete().in('id', accs.map(a => a.id));
    }
  } catch {}
}