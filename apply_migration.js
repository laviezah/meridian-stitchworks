import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.SUPABASE_SESSION_POOL_URL,
});

async function runMigration() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // 1. Create table
    await client.query(`
      create table if not exists public.support_case_assignments (
        id uuid primary key default gen_random_uuid(),
        job_id uuid not null references public.production_jobs(id) on delete cascade,
        staff_profile_id uuid not null references public.staff_profiles(id) on delete cascade,
        assigned_by uuid not null references public.profiles(id),
        assigned_at timestamptz not null default now(),
        unassigned_at timestamptz,
        unassigned_reason text,
        status text not null default 'active'
        check (status in ('active','inactive','revoked')),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
    `);
    
    // 2. Create indexes
    await client.query(`
      create index if not exists idx_support_case_job_staff
        on public.support_case_assignments (job_id, staff_profile_id);
    `);
    await client.query(`
      create index if not exists idx_support_case_status
        on public.support_case_assignments (status);
    `);
    
    // 3. Update the function - drop and recreate
    await client.query(`
      drop function if exists public.support_assigned_to_job(uuid);
    `);
    
    await client.query(`
      create function public.support_assigned_to_job(p_job_id uuid)
      returns boolean
      language sql
      stable
      set search_path = public, pg_temp
      as \$\$,
      declare
      begin
      end \$\$;
    `);
    
    // Actually the function body needs to be correct. Let me use the proper SQL.
    // The issue is that the pg client may have trouble with the $$ delimiter.
    // Let me try a different approach: use a temporary function name then rename.
    
    await client.query(`
      create or replace function public.support_assigned_to_job(p_job_id uuid)
      returns boolean
      language sql
      stable
      set search_path = public, pg_temp
      as \$\$ select exists (
        select 1
        from public.support_case_assignments sco
        where sco.job_id = p_job_id
          and sco.staff_profile_id = auth.uid()
          and sco.unassigned_at is null
          and sco.status = 'active'
      ); \$\$;
    `);
    
    await client.query('COMMIT');
    console.log('Migration applied successfully');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', err.message);
    // Show the error stack
    console.error(err.stack);
  } finally {
    await client.release();
    await pool.end();
  }
}

runMigration();
