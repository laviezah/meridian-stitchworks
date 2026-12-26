// Clean up leftover R52 fixtures from previous failed test runs.
import pg from 'pg';

const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  
  // Find all R52 accounts
  const accts = await db.query("select id from customer_accounts where name like 'R52 %'");
  const acctIds = accts.rows.map(r => r.id);
  console.log('Cleaning up', acctIds.length, 'accounts');
  
  if (acctIds.length === 0) {
    console.log('Nothing to clean up');
    process.exit(0);
  }
  
  // Delete in FK order (children first)
  const jobIds = await db.query(
    `select id from production_jobs where order_item_id in (select id from order_items where order_id in (select id from orders where account_id = any($1)))`,
    [acctIds]
  );
  const jIds = jobIds.rows.map(r => r.id);
  
  if (jIds.length > 0) {
    await db.query(`DELETE FROM workflow_events WHERE entity_id = any($1)`, [jIds]);
    await db.query(`DELETE FROM notifications WHERE payload->>'job_id' = any($1)`, [jIds]);
    await db.query(`DELETE FROM job_submission_versions WHERE job_id = any($1)`, [jIds]);
    await db.query(`DELETE FROM job_assignments WHERE job_id = any($1)`, [jIds]);
    await db.query(`DELETE FROM production_jobs WHERE id = any($1)`, [jIds]);
  }
  
  const oiIds = await db.query(
    `select id from order_items where order_id in (select id from orders where account_id = any($1))`,
    [acctIds]
  );
  const oiList = oiIds.rows.map(r => r.id);
  if (oiList.length > 0) {
    await db.query(`DELETE FROM order_items WHERE id = any($1)`, [oiList]);
  }
  
  await db.query(`DELETE FROM orders WHERE account_id = any($1)`, [acctIds]);
  
  // Delete quote-related data
  await db.query(
    `DELETE FROM quote_versions WHERE id in (select quote_version_id from orders where account_id = any($1))`,
    [acctIds]
  );
  await db.query(
    `DELETE FROM quotes WHERE id in (select quote_id from orders where account_id = any($1))`,
    [acctIds]
  );
  await db.query(
    `DELETE FROM quote_requests WHERE account_id = any($1)`,
    [acctIds]
  );
  
  // Delete manager_client_assignments for profiles tied to these accounts
  await db.query(
    `DELETE FROM manager_client_assignments WHERE account_id = any($1)`,
    [acctIds]
  );
  
  // Delete the accounts
  await db.query(`DELETE FROM customer_accounts WHERE id = any($1)`, [acctIds]);
  
  console.log('Cleanup complete');
} catch (err) {
  console.error('Cleanup error:', err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
