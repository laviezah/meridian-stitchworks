import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  // Find the most recent test's support staff and their assignments
  const r = await db.query(`
    select sp.id, sp.profile_id, sp.display_name
    from staff_profiles sp
    where sp.display_name = 'support'
    order by sp.created_at desc limit 1
  `);
  console.log('Most recent support staff:', r.rows[0]);
  if (r.rows[0]) {
    const r2 = await db.query(`
      select sco.job_id, sco.status, pj.job_reference, pj.status as job_status
      from support_case_assignments sco
      join production_jobs pj on pj.id = sco.job_id
      where sco.staff_profile_id = $1
      order by sco.created_at desc
    `, [r.rows[0].id]);
    console.log('Assignments for most recent support staff:');
    r2.rows.forEach(x => console.log('job:', x.job_reference, 'assign_status:', x.status, 'job_status:', x.job_status));
  }
} finally {
  await db.end();
}
