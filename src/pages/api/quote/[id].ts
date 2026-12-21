import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type Row = Record<string, unknown>;

/**
 * GET /api/quote/[id] — the customer (or assigned manager/admin) views the
 * quote for their request (id = quote_request id), plus the originating
 * request and its line items so the quote can show "what you asked for"
 * alongside the pricing. RLS scopes every read to the caller.
 */
export const GET: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const qrId = params.id;
  if (!qrId) return json(400, { error: 'Missing request id.' });

  const { data: quote, error } = await supabase
    .from('quotes')
    .select('id, current_version_id, quote_versions(id, version_number, status, subtotal, discount, shipping, tax, total, shipping_mode, turnaround_text, terms, expires_at, accepted_at, quote_version_items(id, line_number, description, quantity, unit_price, amount, pricing_mode, service_category, turnaround))')
    .eq('quote_request_id', qrId)
    .maybeSingle();
  if (error) return json(500, { error: 'Could not load quote.' });
  if (!quote) return json(404, { error: 'No quote yet.' });

  // Originating request + its line items (RLS-scoped), for "what you asked for".
  const { data: quoteRequest } = await supabase
    .from('quote_requests')
    .select('id, category, account_id, status, created_at')
    .eq('id', qrId).maybeSingle();
  const { data: requestItems } = await supabase
    .from('quote_request_items')
    .select('id, line_number, description, quantity, specifications')
    .eq('quote_request_id', qrId)
    .order('line_number', { ascending: true });

  return json(200, { quote: quote as unknown as Row, request: quoteRequest ?? null, requestItems: requestItems ?? [] });
};