// Partner-order invariants (M14 / V2, Q11) — database-level proofs for the
// outsourced-patch flow:
//   * exactly one partner order per confirmed Patch order (unique order_id)
//   * every bridge item must belong to the partner order's order
//   * `sent` is unreachable until EVERY design item of the order is covered by
//     this partner order AND has an approved patch_prep job AND an approved
//     proof (or an approved proof decision)
//   * removing coverage after a send forces a reset and re-blocks send
//
// Requires: migrations 0011 applied, .env.test.local (isolated test project).
import './lib/env.mjs';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!SECRET) { console.error('Missing Supabase secret key'); process.exit(2); }

const TAG = 'POI-' + Date.now().toString(36);
const PW = 'TestPass123!';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, detail); }
};

const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL, connectionTimeoutMillis: 10000 });
await db.connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const sql = async (sqlText, params) => db.query(sqlText, params);

const svc = createClient(process.env.SUPABASE_URL, SECRET, { auth: { persistSession: false } });

const ids = { account: null, profile: null, quoteRequest: null, quote: null, version: null, order: null, items: [], partner: null, po: null };
let otherOrder = null;
let otherVersion = null;
let orderItemIds = [];
const createdJobs = [];
const createdProofs = [];
const createdBridges = [];

const errCode = async (fn) => {
  try { await fn(); return null; } catch (e) { return e.code ?? e.message; }
};

try {
  // --- fixtures -----------------------------------------------------------
  const { data: authUser, error: authError } = await svc.auth.admin.createUser({
    email: `${TAG}-user@example.com`,
    password: PW,
    email_confirm: true,
  });
  if (authError || !authUser?.user?.id) throw new Error('createUser failed: ' + (authError?.message ?? 'no user'));
  ids.profile = authUser.user.id;
  await sql(`insert into public.profiles (id, identity_kind, full_name, email)
      values ($1, 'customer', $2, $3)
      on conflict (id) do nothing`,
    [ids.profile, `${TAG} Fixture`, `${TAG}-user@example.com`]);

  const account = await q(`insert into public.customer_accounts (name, code)
      values ($1, $2) returning id`, [`${TAG} Account`, `C-${TAG.slice(-6)}`]);
  ids.account = account[0].id;

  const qr = await q(`insert into public.quote_requests
      (account_id, submitted_by_profile_id, category, status)
      values ($1, $2, 'patches', 'quote_sent') returning id`,
    [ids.account, ids.profile]);
  ids.quoteRequest = qr[0].id;

  const quote = await q(`insert into public.quotes (quote_request_id, created_by)
      values ($1, $2) returning id`, [ids.quoteRequest, ids.profile]);
  ids.quote = quote[0].id;

  const version = await q(`insert into public.quote_versions
      (quote_id, version_number, status, subtotal, total, created_by)
      values ($1, 1, 'draft', 200, 200, $2) returning id`,
    [ids.quote, ids.profile]);
  ids.version = version[0].id;
  await sql(`update public.quotes set current_version_id = $1 where id = $2`, [ids.version, ids.quote]);

  for (let i = 1; i <= 2; i++) {
    const item = await q(`insert into public.quote_version_items
        (quote_version_id, line_number, description, quantity, unit_price, amount, service_category)
        values ($1, $2, $3, 1, 100, 100, 'patches') returning id`,
      [ids.version, i, `Patch item ${i}`]);
    ids.items.push(item[0].id);
  }

  const order = await q(`insert into public.orders
      (quote_id, quote_version_id, account_id, status, total)
      values ($1, $2, $3, 'confirmed', 200) returning id`,
    [ids.quote, ids.version, ids.account]);
  ids.order = order[0].id;

  for (const itemId of ids.items) {
    const row = await q(`insert into public.order_items
        (order_id, quote_version_item_id, description, quantity, unit_price, amount, service_category)
        select $1, v.id, v.description, v.quantity, v.unit_price, v.amount, v.service_category
        from public.quote_version_items v where v.id = $2 returning id`,
      [ids.order, itemId]);
    orderItemIds.push(row[0].id);
  }

  const partner = await q(`insert into public.partners (name, capabilities)
      values ($1, 'patches') returning id`, [`${TAG} Partner`]);
  ids.partner = partner[0].id;

  const makeJob = async (orderItemId) => {
    const r = await q(`insert into public.production_jobs
        (order_item_id, job_type, title, status, created_by)
        values ($1, 'patch_prep', 'Patch prep', 'approved', $2) returning id`,
      [orderItemId, ids.profile]);
    createdJobs.push(r[0].id);
    return r[0].id;
  };
  const makeProof = async (orderItemId) => {
    const r = await q(`insert into public.proofs
        (order_item_id, version, status, created_by)
        values ($1, 1, 'approved', $2) returning id`,
      [orderItemId, ids.profile]);
    createdProofs.push(r[0].id);
    return r[0].id;
  };

  for (const itemId of orderItemIds) {
    await makeJob(itemId);
    await makeProof(itemId);
  }

  const po = await q(`insert into public.partner_orders
      (order_id, partner_id, status, created_by)
      values ($1, $2, 'draft', $3) returning id`,
    [ids.order, ids.partner, ids.profile]);
  ids.po = po[0].id;

  for (const itemId of orderItemIds) {
    const b = await q(`insert into public.partner_order_items (partner_order_id, order_item_id)
        values ($1, $2) returning order_item_id`, [ids.po, itemId]);
    createdBridges.push(b[0].order_item_id);
  }

  // --- invariants --------------------------------------------------------
  // 1) one partner order per Patch order
  const dupCode = await errCode(() => sql(`insert into public.partner_orders
      (order_id, partner_id, status, created_by)
      values ($1, $2, 'draft', $3)`, [ids.order, ids.partner, ids.profile]));
  ok('second partner order for the same order is rejected (unique order_id)',
    dupCode === '23505', `code=${dupCode}`);

  // 2) bridge item from a different order is rejected
  const otherVersionRow = await q(`insert into public.quote_versions
      (quote_id, version_number, status, subtotal, total, created_by)
      values ($1, 2, 'draft', 0, 0, $2) returning id`, [ids.quote, ids.profile]);
  const otherVersion = otherVersionRow[0].id;
  const other = await q(`insert into public.orders
      (quote_id, quote_version_id, account_id, status, total)
      values ($1, $2, $3, 'confirmed', 0) returning id`,
    [ids.quote, otherVersion, ids.account]);
  otherOrder = other[0].id;
  const otherItem = await q(`insert into public.order_items
      (order_id, quote_version_item_id, description, quantity, unit_price, amount, service_category)
      select $1, v.id, v.description, v.quantity, v.unit_price, v.amount, v.service_category
      from public.quote_version_items v where v.id = $2 returning id`,
    [otherOrder, ids.items[0]]);
  const bridgeCode = await errCode(() => sql(`insert into public.partner_order_items (partner_order_id, order_item_id)
      values ($1, $2)`, [ids.po, otherItem[0].id]));
  ok('bridge item from another order is rejected (belongs-to-order trigger)',
    bridgeCode === 'P0001', `code=${bridgeCode}`);

  // 3) send is blocked while any item is uncovered
  await sql(`delete from public.partner_order_items where partner_order_id = $1 and order_item_id = $2`,
    [ids.po, orderItemIds[0]]);
  const blockCode = await errCode(() => sql(`update public.partner_orders set status = 'sent' where id = $1`, [ids.po]));
  ok('send blocked when a design item is not covered by the partner order',
    blockCode === 'P0001', `code=${blockCode}`);

  // 4) send is blocked when an approved prep job is missing
  await sql(`insert into public.partner_order_items (partner_order_id, order_item_id) values ($1, $2)`,
    [ids.po, orderItemIds[0]]);
  await sql(`update public.production_jobs set status = 'queued' where order_item_id = $1 and job_type = 'patch_prep'`,
    [orderItemIds[0]]);
  const jobCode = await errCode(() => sql(`update public.partner_orders set status = 'sent' where id = $1`, [ids.po]));
  ok('send blocked when a design item lacks an approved patch_prep job',
    jobCode === 'P0001', `code=${jobCode}`);

  // 5) send is blocked when an approved proof is missing
  await sql(`update public.production_jobs set status = 'approved' where order_item_id = $1 and job_type = 'patch_prep'`,
    [orderItemIds[0]]);
  await sql(`delete from public.proofs where order_item_id = $1`, [orderItemIds[0]]);
  const proofCode = await errCode(() => sql(`update public.partner_orders set status = 'sent' where id = $1`, [ids.po]));
  ok('send blocked when a design item lacks an approved proof',
    proofCode === 'P0001', `code=${proofCode}`);

  // 6) full coverage reaches sent
  await sql(`insert into public.proofs (order_item_id, version, status, created_by)
      values ($1, 1, 'approved', $2)`, [orderItemIds[0], ids.profile]);
  await sql(`update public.partner_orders set status = 'sent' where id = $1`, [ids.po]);
  const sent = await q(`select status from public.partner_orders where id = $1`, [ids.po]);
  ok('send succeeds with full coverage (all items, jobs, proofs)',
    sent[0]?.status === 'sent', JSON.stringify(sent[0]));

  // 7) after a send, removing coverage requires a reset and re-blocks
  await sql(`delete from public.partner_order_items where partner_order_id = $1 and order_item_id = $2`,
    [ids.po, orderItemIds[1]]);
  await sql(`update public.partner_orders set status = 'draft' where id = $1`, [ids.po]);
  const afterCode = await errCode(() => sql(`update public.partner_orders set status = 'sent' where id = $1`, [ids.po]));
  ok('after reset, send is re-blocked by missing coverage',
    afterCode === 'P0001', `code=${afterCode}`);

  // 8) restored coverage sends again
  await sql(`insert into public.partner_order_items (partner_order_id, order_item_id) values ($1, $2)`,
    [ids.po, orderItemIds[1]]);
  await sql(`update public.partner_orders set status = 'sent' where id = $1`, [ids.po]);
  const resent = await q(`select status from public.partner_orders where id = $1`, [ids.po]);
  ok('coverage restored sends again', resent[0]?.status === 'sent', JSON.stringify(resent[0]));

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
} catch (e) {
  console.error('FATAL', e);
  fail++;
} finally {
  // cleanup: children first, then parents; verify no leftovers by tag
  try {
    if (ids.po) {
      await sql(`delete from public.partner_order_items where partner_order_id = $1`, [ids.po]);
      await sql(`delete from public.partner_orders where id = $1`, [ids.po]);
    }
    if (otherOrder) {
      await sql(`delete from public.order_items where order_id = $1`, [otherOrder]);
      await sql(`delete from public.orders where id = $1`, [otherOrder]);
      await sql(`delete from public.quote_version_items where quote_version_id = $1`, [otherVersion]);
      await sql(`delete from public.quote_versions where id = $1`, [otherVersion]);
    }
    await sql(`delete from public.proofs where order_item_id = any($1::uuid[])`, [orderItemIds]);
    await sql(`delete from public.production_jobs where order_item_id = any($1::uuid[])`, [orderItemIds]);
    await sql(`delete from public.order_items where order_id = $1`, [ids.order]);
    await sql(`delete from public.orders where id = $1`, [ids.order]);
    await sql(`delete from public.quote_version_items where quote_version_id = $1`, [ids.version]);
    await sql(`delete from public.quotes where id = $1`, [ids.quote]);
    await sql(`delete from public.quote_requests where id = $1`, [ids.quoteRequest]);
    await sql(`delete from public.customer_accounts where id = $1`, [ids.account]);
    await sql(`delete from public.partners where id = $1`, [ids.partner]);
    await sql(`delete from auth.users where id = $1`, [ids.profile]);
    const orphans = await q(`select
        (select count(*)::int from public.partner_orders where created_by = $1) po,
        (select count(*)::int from public.order_items where order_id in (select id from public.orders where account_id = $2)) oi`,
      [ids.profile, ids.account]);
    ok('cleanup verified (no leftover fixture rows)',
      orphans[0]?.po === 0 && orphans[0]?.oi === 0, JSON.stringify(orphans[0]));
  } catch (e) {
    console.error('CLEANUP FAILED:', e.message);
    fail++;
  } finally {
    await db.end();
  }
}

if (fail > 0) process.exit(1);