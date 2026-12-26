import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  // Check for the support staff created in the last test run
  const r = await db.query(`
    select sp.id, sp.profile_id, sp.display_name
    from staff_profiles sp
    where sp.id = 'c893ca8b-5dc6-42a6-bf01-6f7c79781854'
  `);
  console.log('Support staff from test:', r.rows[0]);

  // Check support_case_assignments for that staff
  const r2 = await db.query(`
    select sco.job_id, sco.status, sco.unassigned_at, pj.job_reference, pj.status as job_status
    from support_case_assignments sco
    join production_jobs pj on pj.id = sco.job_id
    where sco.staff_profile_id = 'c893ca8b-5dc6-42a6-bf01-6f7c79781854'
    order by sco.created_at desc
  `);
  console.log('Assignments for that staff:');
  r2.rows.forEach(x => console.log('job:', x.job_reference, 'assign_status:', x.status, 'unassigned:', x.unassigned_at, 'job_status:', x.job_status));
} finally {
  await db.end();
}
