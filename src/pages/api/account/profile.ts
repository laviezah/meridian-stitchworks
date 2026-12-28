import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length > max) return null;
  return t;
};

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user) return json(401, { error: 'Sign in required.' });

  const { data, error } = await supabase.rpc('customer_my_profile');
  if (error) return json(403, { error: error.message });
  return json(200, { profiles: data ?? [] });
};

export const PUT: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user) return json(401, { error: 'Sign in required.' });

  const body = await request.json().catch(() => null);
  const accountId = typeof body?.account_id === 'string' ? body.account_id.trim() : '';
  const companyName = str(body?.company_name, 200);
  const phone = str(body?.phone, 40);
  const address = str(body?.address, 300);

  if (!accountId) return json(400, { error: 'account_id is required.' });
  if (companyName === null || phone === null || address === null) {
    return json(400, { error: 'One or more fields are too long.' });
  }
  if (!companyName && !phone && !address) {
    return json(400, { error: 'Provide at least one field.' });
  }

  const { error } = await supabase.rpc('customer_update_business_profile', {
    p_account_id: accountId,
    p_company_name: companyName ?? '',
    p_phone: phone ?? '',
    p_address: address ?? '',
  });

  if (error) {
    if (error.code === '28000') return json(401, { error: 'Sign in required.' });
    if (error.code === '42501') return json(403, { error: error.message });
    return json(400, { error: error.message });
  }
  return json(200, { ok: true });
};