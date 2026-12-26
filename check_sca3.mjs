import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  // Find support staff profiles
  const r = await db.query(`
    select sp.id, sp.profile_id, sp.display_name, sp.status
    from staff_profiles sp
    where sp.display_name like 'support%'
    order by sp.created_at desc limit 5
  `);
  console.log('Recent support staff profiles:');
  r.rows.forEach(x => console.log('id:', x.id, 'profile_id:', x.profile_id, 'name:', x.display_name, 'status:', x.status));

  // Check support_case_assignments for those staff
  const r2 = await db.query(`
    select sco.job_id, sco.staff_profile_id, sco.status, pj.job_reference, pj.status as job_status
    from support_case_assignments sco
    join production_jobs pj on pj.id = sco.job_id
    where sco.staff_profile_id in (select id from staff_profiles where display_name like 'support%')
    order by sco.created_at desc limit 10
  `);
  console.log('support_case_assignments for those staff:');
  r2.rows.forEach(x => console.log('job:', x.job_reference, 'staff:', x.staff_profile_id, 'assign_status:', x.status, 'job_status:', x.job_status));
} finally {
  await db.end();
}
