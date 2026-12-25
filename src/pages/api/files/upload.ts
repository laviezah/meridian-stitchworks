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

  // JSON upload (base64) is used by the production workspace: multipart POSTs
  // are rejected by the platform's cross-site form guard. JSON keeps the same
  // storage/visibility rules with a content type the guard allows.
  if (request.headers.get('content-type')?.includes('application/json')) {
    const body = await request.json().catch(() => null);
    const fileName = typeof body?.filename === 'string' ? body.filename : '';
    const contentType = typeof body?.contentType === 'string' ? body.contentType : '';
    const data = typeof body?.data === 'string' ? body.data : '';
    if (!fileName || !ALLOWED.has(contentType)) return json(400, { error: 'A valid file name and type are required.' });
    let buffer: Buffer;
    try {
      buffer = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
    } catch {
      return json(400, { error: 'Invalid file data.' });
    }
    if (buffer.length === 0) return json(400, { error: 'File is required.' });
    if (buffer.length > MAX_BYTES) return json(413, { error: 'File exceeds 25 MB.' });

    const purpose = 'work';
    const { data: memberships } = await userClient
      .from('customer_account_memberships')
      .select('account_id')
      .eq('profile_id', ctx.user.id);
    const visibility = memberships && memberships.length > 0 ? 'customer' : 'staff';

    const admin = createAdminClient();
    const path = `${ctx.user.id}/${Date.now()}-${safeName(fileName)}`;
    const { error: uploadError } = await admin.storage.from('meridian-files').upload(path, buffer, {
      contentType,
      upsert: false,
    });
    if (uploadError) return json(500, { error: 'Upload failed.' });

    const { data: fileRow, error: insertError } = await admin
      .from('stored_files')
      .insert({
        bucket: 'meridian-files',
        object_path: path,
        purpose,
        parent_type: null,
        parent_id: null,
        visibility,
        file_name: fileName,
        mime_type: contentType,
        size_bytes: buffer.length,
        uploaded_by: ctx.user.id,
      })
      .select('id, object_path, file_name')
      .single();
    if (insertError || !fileRow) {
      await admin.storage.from('meridian-files').remove([path]);
      return json(500, { error: 'Could not record the file.' });
    }
    return json(201, { id: fileRow.id, path: fileRow.object_path, fileName: fileRow.file_name });
  }

  if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
    return json(400, { error: 'Expected multipart/form-data with a file.' });
  }

  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return json(400, { error: 'File is required.' });
  if (file.size > MAX_BYTES) return json(413, { error: 'File exceeds 25 MB.' });
  if (!ALLOWED.has(file.type)) return json(415, { error: 'Unsupported file type.' });

  const purpose = String(form.get('purpose') ?? 'artwork');

  // Visibility is server-controlled from the uploader's identity, never from the
  // client. Customers uploading their own artwork are 'customer' (retrievable by
  // them); staff uploads are 'staff' (working files for the team).
  const { data: memberships } = await userClient
    .from('customer_account_memberships')
    .select('account_id')
    .eq('profile_id', ctx.user.id);
  const visibility = memberships && memberships.length > 0 ? 'customer' : 'staff';

  const admin = createAdminClient();
  const path = `${ctx.user.id}/${Date.now()}-${safeName(file.name)}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await admin.storage.from('meridian-files').upload(path, buffer, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadError) return json(500, { error: 'Upload failed.' });

  // Parent is NOT set here: files are attached to a quote request server-side
  // via attach_artwork() (see api/quotes/request.ts), which re-checks ownership.
  const { data: fileRow, error: insertError } = await admin
    .from('stored_files')
    .insert({
      bucket: 'meridian-files',
      object_path: path,
      purpose,
      parent_type: null,
      parent_id: null,
      visibility,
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
