import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../lib/supabase/server';
import { handleCustomerSignup } from '../../../lib/customer-signup';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const body = await request.json().catch(() => null);
  return handleCustomerSignup({
    email: body?.email,
    password: body?.password,
    fullName: body?.fullName,
    companyName: body?.companyName,
    origin: new URL(request.url).origin,
    supabase,
    getAdmin: () => createAdminClient(),
  });
};
