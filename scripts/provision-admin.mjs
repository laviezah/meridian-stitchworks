// One-time bootstrap: create the first Admin account and grant the admin role.
// Run with the service-role key (server-only). Never expose this to the public.
//
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' \
//   SUPABASE_URL=https://... SUPABASE_SECRET_KEY=... node scripts/provision-admin.mjs
//
// Idempotent: if the user exists it signs in and grants the role if missing.

import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;

if (!url || !serviceKey || !email || !password) {
  console.error('Missing SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_EMAIL or ADMIN_PASSWORD.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function ensureUser() {
  const { data: list, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listError) throw listError;

  const existing = list.users.find((u) => u.email === email);
  if (existing) return existing.id;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user.id;
}

async function main() {
  const userId = await ensureUser();
  console.log(`User ready: ${email} (${userId})`);

  const { data: adminRole, error: roleError } = await admin
    .from('system_roles')
    .select('id')
    .eq('key', 'admin')
    .single();
  if (roleError || !adminRole) throw new Error('admin role not found; run migration 0002 first.');

  const { error: assignError } = await admin.from('user_role_assignments').insert({
    profile_id: userId,
    role_id: adminRole.id,
    granted_by: null,
  });

  if (assignError && !assignError.message.includes('duplicate')) throw assignError;
  console.log('Admin role granted (or already present).');
}

main().catch((err) => {
  console.error('Bootstrap failed:', err.message);
  process.exit(1);
});
