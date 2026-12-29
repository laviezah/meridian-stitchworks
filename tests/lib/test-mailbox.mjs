// Controlled test mailbox for the test Supabase project.
//
// The test project's mail sender is rate-limited, so the signup E2E must not
// depend on delivered email. This helper builds the same confirmation link the
// mailer would send (via the Admin API's link generator) and completes the real
// token flow: GET /auth/v1/verify -> 303 -> session token exchange. That
// exercises actual token verification and session issuance without sending mail
// and without touching production.
import { createClient } from '@supabase/supabase-js';

export function supabaseUrl() {
  const url = process.env.SUPABASE_URL;
  if (!url) throw new Error('SUPABASE_URL is not set');
  return url;
}

export function adminClient() {
  const url = supabaseUrl();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('SUPABASE_SECRET_KEY is not set');
  return createClient(url, key, { auth: { persistSession: false } });
}

export function anonClient() {
  const url = supabaseUrl();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error('SUPABASE_PUBLISHABLE_KEY is not set');
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Create an unconfirmed auth user through the Admin API. No email is sent. */
export async function createUnconfirmedUser(admin, { email, password, fullName, companyName }) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: false,
    user_metadata: {
      full_name: fullName ?? '',
      company_name: companyName ?? '',
      identity_kind: 'customer',
    },
  });
  if (error) throw new Error(`createUser(${email}) failed: ${error.message}`);
  return data.user;
}

/**
 * Turn an unconfirmed email into a confirmed session by completing the real
 * confirmation link flow (the link Supabase would have emailed).
 * Returns the session (access_token/refresh_token) and the confirmed user.
 */
export async function confirmViaLink(admin, { email, redirectTo }) {
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'signup',
    email,
    options: { redirectTo },
  });
  if (error) throw new Error(`generateLink(${email}) failed: ${error.message}`);

  const link = data?.properties?.action_link;
  if (!link) throw new Error(`generateLink(${email}) returned no action_link`);

  const res = await fetch(link, { redirect: 'manual' });
  if (res.status !== 303) {
    throw new Error(`confirm link for ${email} returned HTTP ${res.status}`);
  }
  const location = res.headers.get('location');
  if (!location) throw new Error(`confirm link for ${email} returned no redirect`);
  const fragment = new URLSearchParams(new URL(location).hash.replace(/^#/, ''));
  const refreshToken = fragment.get('refresh_token');
  if (!refreshToken) throw new Error(`confirm link for ${email} returned no refresh_token`);

  const tokenRes = await fetch(`${supabaseUrl()}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const session = await tokenRes.json().catch(() => ({}));
  if (!session?.access_token || !session?.refresh_token) {
    throw new Error(`session exchange for ${email} failed: ${JSON.stringify(session).slice(0, 300)}`);
  }
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    user: session.user,
  };
}

/** Build a client authenticated as the given access token, for RLS/data checks. */
export function clientForAccessToken(accessToken) {
  return createClient(supabaseUrl(), process.env.SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false },
  });
}

/**
 * Log in through the real app route and capture the session cookies the route
 * sets. Returns the response status/body plus a cookie header for follow-up
 * requests (or null when the route does not set cookies).
 */
export async function appLogin(base, email, password) {
  const res = await fetch(`${base}/api/auth/login/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  const cookies = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  return { status: res.status, body, cookies: cookies || null };
}

/** Poll the Admin API until an auth user exists (auth.signUp -> listUsers can lag). */
export async function waitForUserByEmail(admin, email, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  const target = email.toLowerCase();
  while (Date.now() < deadline) {
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
    const found = (data?.users ?? []).find((u) => (u.email ?? '').toLowerCase() === target);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}