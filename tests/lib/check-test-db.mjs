import('pg').then(async ({default:pg})=>{
const db=new pg.Client({connectionString:process.env.SUPABASE_SESSION_POOL_URL}); await db.connect();
const r=await db.query("select tablename from pg_tables where schemaname='public' order by tablename").catch(e=>({rows:[]}));
console.log('ALL TABLES:', r.rows.map(t=>t.tablename).join(', ')||'(none)');
const t=await db.query("SELECT tablename,has_row_level_security from pg_tables where schemaname='public' and has_row_level_security=true order by tablename").catch(e=>({rows:[]}));
console.log('RLS ENABLED:', t.rows.map(r=>r.tablename).join(', ')||'(none)');
['production_jobs','job_assignments','user_role_assignments','system_roles','staff_profiles','workflow_events','job_submission_versions'].forEach(tn=>{
  const t2=await db.query("SELECT count(*) as c FROM public." + tn).catch(e=>({rows:[]}));
  console.log(tn+': rows='+ (t2.rows[0]?.c||'err') +'| rls='+(await db.query("SELECT polname from pg_policies where tablename='"+ tn +"' and schemaname='public'\").catch(e=>({rows:[]})).rows.map(r=>r.polname).join(',')));
});
const h=await db.query("SELECT proname, prosrc FROM pg_proc WHERE proname IN ('support_can_view_job','workflow_events_select_support_own','workflow_events_select_scoped')").catch(e=>({rows:[]}));
console.log('HELPERS:', JSON.stringify(h.rows));
const p=await db.query("SELECT policyname, cmd, permissive, roles, qual FROM pg_policies WHERE tablename='workflow_events'").catch(e=>({rows:[]}));
console.log('WORKFLOW EVENTS POLICIES:', JSON.stringify(p.rows));
const p2=await db.query("SELECT policyname, cmd, permissive, roles, qual FROM pg_policies WHERE tablename='production_jobs'").catch(e=>({rows:[]}));
console.log('PRODUCTION JOBS POLICIES:', JSON.stringify(p2.rows));
await db.end();
}).catch(e=>console.log('ERR:', e.message));