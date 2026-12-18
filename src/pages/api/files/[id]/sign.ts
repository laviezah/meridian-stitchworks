import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../../lib/supabase/server';
import { getSession } from '../../../../lib/auth/session';
import { authorizeAndSign } from '../../../../lib/storage';

export const prerender = false;

export const GET: APIRoute = async ({ request, params, cookies }) => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const userClient = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(userClient);
  if (!ctx.user) return json(401, { error: 'Unauthorized' });

  const fileId = params.id;
  if (!fileId) return json(400, { error: 'Missing file id' });

  // Admin/service client is server-only and used solely to sign after authorization.
  const admin = createAdminClient();
  const result = await authorizeAndSign(admin, fileId, ctx, { expiresIn: 60 });

  if ('error' in result) return json(result.status, { error: result.error });
  return json(200, { url: result.signedUrl, expiresIn: result.expiresIn });
};
