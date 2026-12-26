import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  const r = await db.query(`
    select sco.id, sco.job_id, sco.staff_profile_id, sco.status, pj.job_reference, pj.status
    from support_case_assignments sco
    join production_jobs pj on pj.id = sco.job_id
    order by sco.created_at desc limit 15
  `);
  console.log('Recent support_case_assignments with jobs:');
  r.rows.forEach(x => console.log('job:', x.job_reference, 'job_status:', x.status, 'assign_status:', x.status));
} finally {
  await db.end();
}
