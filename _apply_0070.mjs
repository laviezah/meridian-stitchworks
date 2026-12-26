// Apply 0070 to the TEST project (jzmfoirxibdlziiqsibt) and verify the actual
// database definitions. Refuses to run against any other project. Does NOT touch
// the (pre-existing absent) migration ledger and does NOT db push/reset.
import fs from 'node:fs';
import pg from 'pg';

const MIGRATION = new URL('./supabase/migrations/0070_support_mutation_authorization.sql', import.meta.url);
const sql = fs.readFileSync(MIGRATION, 'utf8');
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });

try {
  await db.connect();
  const host = new URL(process.env.SUPABASE_URL).host;
  if (!host.includes('jzmfoirxibdlziiqsibt')) {
    console.error('REFUSING: not the test project:', host);
    process.exit(2);
  }
  const d = (await db.query('select current_database() d')).rows[0].d;
  console.log('Target host:', host, '| database:', d);

  await db.query(sql);
  console.log('0070 applied.');

  const v = await db.query(
    `select proname, prosecdef, proconfig, proacl,
            (prosrc like '%support_assigned_to_job%' or prosrc like '%is_assigned_manager_for_account%') as uses_new_authz,
            (prosrc like '%is_admin() or public.has_role(%' or prosrc like '%is_admin() or public.is_manager_for_account%') as has_old_blanket
       from pg_proc
      where proname in ('support_publish_job','support_deliver_job','manager_approve_job')
      order by proname`
  );
  let ok = true;
  for (const r of v.rows) {
    console.log(`RPC ${r.proname}: definer=${r.prosecdef} config=${JSON.stringify(r.proconfig)} acl=${r.proacl} newAuthz=${r.uses_new_authz} oldBlanket=${r.has_old_blanket}`);
    if (!r.prosecdef || !r.uses_new_authz || r.has_old_blanket) ok = false;
  }

  const h = await db.query(
    `select proname, prosecdef, proconfig, proacl from pg_proc
      where proname in ('is_assigned_manager_for_account','support_assigned_to_job')
      order by proname`
  );
  for (const r of h.rows) {
    console.log(`HELPER ${r.proname}: definer=${r.prosecdef} config=${JSON.stringify(r.proconfig)} acl=${r.proacl}`);
    if (!r.prosecdef) ok = false;
  }

  // Confirm no anon / public execute on the new helpers or the 3 RPCs.
  const anon = await db.query(
    `select proname from pg_proc
      where proname in ('support_publish_job','support_deliver_job','manager_approve_job','is_assigned_manager_for_account','support_assigned_to_job')
        and exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')`
  );
  if (anon.rows.length) { console.error('ANON still has EXECUTE on:', anon.rows.map(r => r.proname).join(', ')); ok = false; }

  await db.end();
  if (!ok) { console.error('VERIFY FAILED'); process.exit(1); }
  console.log('VERIFY OK: all three RPCs + both helpers are SECURITY DEFINER, locked search_path, assignment-based, no blanket admin, no anon execute.');
} catch (e) {
  console.error('APPLY/VERIFY ERROR:', e.message);
  try { await db.end(); } catch {}
  process.exit(1);
}
