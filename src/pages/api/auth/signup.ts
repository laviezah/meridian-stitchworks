import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../lib/supabase/server';
import { createCustomerAccountFor } from '../../../lib/customer-account-create';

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
  //    group atomically via the service-role client, keyed off the user id from
  //    this server's own signUp response. This works before email confirmation
  //    (the auth.uid()/session-based RPC cannot run in that state).
  let accountId: string;
  try {
    const admin = createAdminClient();
    accountId = await createCustomerAccountFor(admin, authData.user.id, companyName, authData.user.email);
  } catch (err) {
    console.error('[signup] customer account creation failed', err);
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
