import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const body = await request.json().catch(() => null);
  const email = body?.email;

  if (typeof email !== 'string' || !email) {
    return new Response(JSON.stringify({ error: 'Email is required.' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const origin = new URL(request.url).origin;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password/`,
  });

  if (error) {
    return new Response(JSON.stringify({ error: 'Could not send the reset email.' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Always return success to avoid leaking whether an email exists.
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};
