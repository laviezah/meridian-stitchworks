export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

export function rpcErrorResponse(error: { code?: string; message?: string } | null) {
  const code = error?.code ?? '';
  const message = error?.message ?? 'Request failed.';
  if (code === '42501') return json(403, { error: message });
  if (code === 'P0002') return json(404, { error: message });
  if (code === '23505' || code === '23514' || code === '22023' || code === '22000') {
    return json(409, { error: message });
  }
  return json(500, { error: message });
}

export async function requireUser(
  supabase: import('@supabase/supabase-js').SupabaseClient,
): Promise<import('@supabase/supabase-js').User | null> {
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export function jobId(params: Record<string, string | undefined>): string | null {
  const id = params.id;
  return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}