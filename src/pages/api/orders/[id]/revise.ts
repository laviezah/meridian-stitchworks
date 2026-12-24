import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../../lib/supabase/server';
import { json, rpcErrorResponse } from '../../../../lib/api/production';

export const prerender = false;

export const POST: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const orderId = params.id;
  if (!orderId) return json(400, { error: 'A valid order id is required.' });

  const body = await request.json().catch(() => null);
  const orderItemId = body?.order_item_id;
  const reasonCode = typeof body?.reason_code === 'string' ? body.reason_code : '';
  const notes = typeof body?.notes === 'string' ? body.notes : '';
  if (typeof orderItemId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderItemId)) {
    return json(400, { error: 'A valid order_item_id is required.' });
  }
  if (!reasonCode) return json(400, { error: 'A reason_code is required.' });

  const { data, error } = await supabase.rpc('request_job_revision', {
    p_order_item_id: orderItemId,
    p_reason_code: reasonCode,
    p_notes: notes,
  });
  if (error) return rpcErrorResponse(error);
  return json(201, { revision: data });
};