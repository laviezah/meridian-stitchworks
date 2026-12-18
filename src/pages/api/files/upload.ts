import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { createAdminClient } from '../../../lib/supabase/server';
import { getSession } from '../../../lib/auth/session';

export const prerender = false;

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
  'application/zip', 'text/plain', 'application/octet-stream',
]);

function safeName(name: string): string {
  return name.replace(/[^\w.\-]/g, '_').slice(0, 120);
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const userClient = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(userClient);
  if (!ctx.user) return json(401, { error: 'Unauthorized' });

  if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
    return json(400, { error: 'Expected multipart/form-data with a file.' });
  }

  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return json(400, { error: 'File is required.' });
  if (file.size > MAX_BYTES) return json(413, { error: 'File exceeds 25 MB.' });
  if (!ALLOWED.has(file.type)) return json(415, { error: 'Unsupported file type.' });

  const purpose = String(form.get('purpose') ?? 'artwork');
  const parentType = form.get('parentType') ? String(form.get('parentType')) : null;
  const parentId = form.get('parentId') ? String(form.get('parentId')) : null;

  const admin = createAdminClient();
  const path = `${ctx.user.id}/${Date.now()}-${safeName(file.name)}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await admin.storage.from('meridian-files').upload(path, buffer, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadError) return json(500, { error: 'Upload failed.' });

  const { data: fileRow, error: insertError } = await admin
    .from('stored_files')
    .insert({
      bucket: 'meridian-files',
      object_path: path,
      purpose,
      parent_type: parentType,
      parent_id: parentId,
      visibility: 'staff',
      file_name: file.name,
      mime_type: file.type,
      size_bytes: file.size,
      uploaded_by: ctx.user.id,
    })
    .select('id, object_path, file_name')
    .single();

  if (insertError || !fileRow) {
    await admin.storage.from('meridian-files').remove([path]);
    return json(500, { error: 'Could not record the file.' });
  }

  return json(201, { id: fileRow.id, path: fileRow.object_path, fileName: fileRow.file_name });
};
