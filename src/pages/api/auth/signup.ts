import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

function makeAccountCode(): string {
  // Customer code, e.g. C-0142. Uniqueness is enforced by the DB unique index.
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = 'C-';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(
    cookies,
    request.headers.get('cookie'),
  );
  const body = await request.json().catch(() => null);
  const email = body?.email;
  const password = body?.password;
  const fullName = body?.fullName;
  const companyName = body?.companyName;

  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return new Response(JSON.stringify({ error: 'Email and password are required.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (password.length < 8) {
    return new Response(JSON.stringify({ error: 'Password must be at least 8 characters.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (typeof fullName !== 'string' || !fullName.trim()) {
    return new Response(JSON.stringify({ error: 'Full name is required.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (typeof companyName !== 'string' || !companyName.trim()) {
    return new Response(JSON.stringify({ error: 'Company name is required.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  // 1. Create the auth user (public signup can only create a customer identity).
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName.trim(), identity_kind: 'customer' },
      emailRedirectTo: `${new URL(request.url).origin}/login/`,
    },
  });

  if (authError) {
    return new Response(JSON.stringify({ error: 'Could not create the account. Try a different email.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }
  if (!authData.user) {
    return new Response(JSON.stringify({ error: 'Could not create the account.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const userId = authData.user.id;

  // 2. Create the customer account + owner membership + provisional identity group.
  const { data: account, error: accountError } = await supabase
    .from('customer_accounts')
    .insert({ name: companyName.trim(), code: makeAccountCode() })
    .select('id')
    .single();

  if (accountError || !account) {
    return new Response(JSON.stringify({ error: 'Could not create the customer account.' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  const { error: memberError } = await supabase.from('customer_account_memberships').insert({
    account_id: account.id,
    profile_id: userId,
    role: 'owner',
  });

  if (memberError) {
    return new Response(JSON.stringify({ error: 'Could not set up the account membership.' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  // 3. Create a provisional identity group so duplicate accounts can be detected
  //    and the one-free-trial-per-identity rule can be enforced later.
  const { data: group, error: groupError } = await supabase
    .from('customer_identity_groups')
    .insert({ label: companyName.trim(), status: 'provisional' })
    .select('id')
    .single();

  if (!groupError && group) {
    await supabase.from('customer_identity_group_members').insert({
      group_id: group.id,
      account_id: account.id,
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      needsConfirmation: Boolean(authData.session === null),
      accountId: account.id,
    }),
    { status: 201, headers: { 'content-type': 'application/json' } },
  );
};
