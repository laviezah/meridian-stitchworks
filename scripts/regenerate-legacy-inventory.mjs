// Regenerate the legacy/customer verification review inventory from the
// live test database using the admin queue view. Read-only: no status changes.
//
// Usage: node scripts/regenerate-legacy-inventory.mjs
// Writes docs/legacy-verification-review-2026-12-28.csv

import '../tests/lib/env.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const OUT = fileURLToPath(new URL('../docs/legacy-verification-review-2026-12-28.csv', import.meta.url));

const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
await db.connect();

const { rows } = await db.query(
  'select * from public.admin_business_verification_queue() order by account_created_at desc, account_id'
);

const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const proposed = (r) => {
  if (r.provenance === 'legacy') {
    return {
      classification: 'Established',
      status: 'Owner review required — no verification evidence.',
      reason: 'No verification evidence. Active status, Order history, email confirmation and identity-group status are contextual only.',
    };
  }
  if (r.provenance === 'test_created') {
    return {
      classification: 'Test-created',
      status: 'Test-created — not a legacy review item.',
      reason: 'Synthetic test-owner email and account creation in the test period. Do not delete; exclude from the legacy review.',
    };
  }
  return {
    classification: 'Uncertain',
    status: 'Owner review required — provenance uncertain.',
    reason: 'Origin not established from available evidence. Do not infer verification or bulk-change status.',
  };
};

const header = [
  'account_id',
  'business_name',
  'account_name',
  'account_created_at',
  'verification_status',
  'decided_at',
  'decided_by',
  'reason',
  'notes',
  'identity_group_id',
  'identity_group_status',
  'owner_email',
  'owner_name',
  'order_count',
  'latest_order_at',
  'phone',
  'address',
  'email_domain',
  'provenance',
  'provenance_basis',
  'classification',
  'proposed_status',
  'proposed_reason',
  'event_count',
  'material_change_count',
  'events_json',
];

const lines = [header.join(',')];
let counts = { Established: 0, 'Test-created': 0, Uncertain: 0 };

for (const r of rows) {
  const p = proposed(r);
  counts[p.classification] = (counts[p.classification] ?? 0) + 1;
  lines.push(
    [
      r.account_id,
      r.business_name,
      r.name,
      r.account_created_at,
      r.verification_status,
      r.decided_at,
      r.decided_by,
      r.reason,
      r.notes,
      r.group_id,
      r.group_status,
      r.owner_email,
      r.owner_name,
      r.order_count,
      r.latest_order_at,
      r.phone,
      r.address,
      r.email_domain,
      r.provenance,
      r.provenance_basis,
      p.classification,
      p.status,
      p.reason,
      Array.isArray(r.events) ? r.events.length : 0,
      Array.isArray(r.events) ? r.events.filter((e) => e.source === 'material_change').length : 0,
      JSON.stringify(r.events ?? []),
    ]
      .map(esc)
      .join(',')
  );
}

fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${rows.length} rows to ${OUT}`);
console.log(counts);
await db.end();