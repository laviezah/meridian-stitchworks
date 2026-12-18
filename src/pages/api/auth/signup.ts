import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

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

  // 2. Create the customer account + owner membership + provisional identity
  //    group atomically via a security-definer RPC (auth.uid() is the owner).
  const { data: accountId, error: accountError } = await supabase.rpc('create_customer_account', {
    p_name: companyName.trim(),
  });

  if (accountError || !accountId) {
    return new Response(JSON.stringify({ error: 'Could not create the customer account.' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      needsConfirmation: Boolean(authData.session === null),
      accountId,
    }),
    { status: 201, headers: { 'content-type': 'application/json' } },
  );
};
