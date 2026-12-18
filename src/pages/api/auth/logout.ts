import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const supabase = createSupabaseServerClient(
    cookies,
    request.headers.get('cookie'),
  );
  const { error } = await supabase.auth.signOut();
  if (error) {
    return new Response(JSON.stringify({ error: 'Could not sign out.' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
  return redirect('/login/');
};
