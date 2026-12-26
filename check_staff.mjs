import pg from 'pg';
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  const r = await db.query(`
    select sp.id, sp.profile_id, sp.display_name, sp.status
    from staff_profiles sp
    where sp.display_name = 'support'
    order by sp.created_at desc limit 1
  `);
  console.log('Most recent support staff:', r.rows[0]);
  if (r.rows[0]) {
    const r2 = await db.query(`
      select id, email from auth.users where id = $1
    `, [r.rows[0].profile_id]);
    console.log('Auth user for that profile_id:', r2.rows[0]);
  }
} finally {
  await db.end();
}
