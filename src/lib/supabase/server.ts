import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import type { AstroCookies } from 'astro';

type ServerClient = ReturnType<typeof createServerClient>;

function parseCookies(header: string | null): Array<{ name: string; value: string }> {
  if (!header) return [];
  return header.split(';').map((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return { name: part.trim(), value: '' };
    return { name: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
  });
}

/**
 * Creates a request-scoped Supabase client that reads and writes the
 * auth session through Astro cookies. AstroCookies has no getAll(), so the
 * full cookie jar is read from the request Cookie header.
 */
export function createSupabaseServerClient(
  cookies: AstroCookies,
  cookieHeader: string | null,
): ServerClient {
  return createServerClient(
    import.meta.env.SUPABASE_URL,
    import.meta.env.SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return parseCookies(cookieHeader);
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            cookies.set(name, value, options);
          }
        },
      },
    },
  );
}

/**
 * Admin client using the service-role key. Server-only; never ship to the browser.
 * Call only from server APIs/actions and admin-only code paths.
 */
export function createAdminClient(): SupabaseClient {
  const url = import.meta.env.SUPABASE_URL;
  const serviceKey = import.meta.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set server-side.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
