import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  const r = await db.query(`
    select sco.job_id, sco.staff_profile_id, sco.status, pj.job_reference, pj.status as job_status
    from support_case_assignments sco
    join production_jobs pj on pj.id = sco.job_id
    order by sco.created_at desc limit 10
  `);
  console.log('Most recent support_case_assignments:');
  r.rows.forEach(x => console.log('job:', x.job_id, 'ref:', x.job_reference, 'assign_status:', x.status, 'job_status:', x.job_status, 'staff:', x.staff_profile_id));
} finally {
  await db.end();
}
