import { createBrowserClient } from '@supabase/ssr';

/** Browser Supabase client. Uses the publishable/anon key and the shared cookie jar. */
export function supabaseBrowser() {
  return createBrowserClient(
    import.meta.env.PUBLIC_SUPABASE_URL,
    import.meta.env.PUBLIC_SUPABASE_ANON_KEY,
  );
}
