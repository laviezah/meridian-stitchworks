import type { SupabaseClient } from '@supabase/supabase-js';

// Minimal structural type for the client used only for auth.signUp (the SSR
// server client). Kept narrow so the handler has no runtime Supabase import and
// stays unit-testable with plain mocks.
type SignupSupabase = {
  auth: {
    signUp: (opts: {
      email: string;
      password: string;
      options: { data: Record<string, string>; emailRedirectTo: string };
    }) => Promise<{
      data: { user?: { id: string; email?: string; identities?: unknown[] } | null; session?: unknown } | null;
      error?: { message?: string; status?: number; code?: string } | null;
    }>;
  };
};

/**
 * Core public signup flow (Round 19).
 *
 * 1. Validate inputs (mirrors the route's existing checks).
 * 2. Create the Auth user (public signup can only create a customer identity).
 * 3. Create the customer account + owner membership + identity signal + provisional
 *    identity group atomically via create_customer_account_at_signup (SECURITY DEFINER).
 *    Full name is optional; the account label falls back to the email local part
 *    (or "Customer") so email + password alone is enough to register.
 * 4. On account-creation failure AFTER the Auth user exists, delete the orphaned
 *    Auth user (best-effort) and return a generic 500 — no account response, and
 *    no internal error or credentials leaked to the customer.
 *
 * The Supabase clients are injected (the route supplies the real ones; unit tests
 * supply mocks). Production behavior is unchanged.
 */
export async function handleCustomerSignup(input: {
  email: unknown;
  password: string;
  fullName: unknown;
  companyName: unknown;
  origin: string;
  supabase: SignupSupabase;
  getAdmin: () => SupabaseClient;
}): Promise<Response> {
  const { email, password, fullName, companyName, origin, supabase, getAdmin } = input;
  const fullNameValue = typeof fullName === 'string' ? fullName.trim() : '';

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return json(400, { error: 'Email and password are required.' });
  }
  // Password rule (frontend and backend agree): minimum length only. No
  // upper/lower/number/symbol combination requirement; Supabase Auth remains
  // responsible for its own breach/leaked-password protections.
  if (password.length < 8) {
    return json(400, { error: 'Password must be at least 8 characters.' });
  }
  // Company name is optional at signup. It is collected progressively during
  // onboarding; it is never fabricated here and never required to register.
  // Full name is optional too; the account label falls back to the email local
  // part (or "Customer") in the provisioning RPC.

  // 1. Create the auth user.
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullNameValue, identity_kind: 'customer' },
      emailRedirectTo: `${origin}/login/`,
    },
  });

  if (authError) {
    // Distinguish a transient email-send rate limit (429 over_email_send_rate_limit)
    // from a real rejection (e.g. already registered). A rate limit is not fixed by
    // trying a different email — it needs a short wait — so return 429 with a
    // retryable message instead of the misleading 400 "Try a different email".
    const msg = authError.message ?? '';
    const isRateLimit =
      authError.status === 429 ||
      authError.code === 'over_email_send_rate_limit' ||
      /rate limit/i.test(msg);
    if (isRateLimit) {
      return json(429, {
        error: 'Too many signup emails were sent just now. Please wait a moment and try again.',
      });
    }
    // Auth failed before any user was created — no cleanup needed.
    return json(400, { error: 'Could not create the account. Try a different email.' });
  }
  if (!authData?.user) {
    return json(400, { error: 'Could not create the account.' });
  }

  // Supabase can return an identity-less stub for an address that is already
  // registered (enumeration protection) instead of a distinct error. That stub
  // is not a provisionable auth user: provisioning it would fail and could
  // trigger misleading cleanup. Reject it as a duplicate without touching data.
  // (A missing identities field is not treated as a stub: mocks and older
  // responses may omit it.)
  const identities = authData.user.identities;
  const identityLessStub = Array.isArray(identities) && identities.length === 0;
  const returnedEmail = (authData.user.email ?? '').toLowerCase();
  const emailMismatch = returnedEmail !== '' && returnedEmail !== email.toLowerCase();
  if (identityLessStub || emailMismatch) {
    return json(400, { error: 'Could not create the account. Try a different email.' });
  }

  const userId = authData.user.id;

  // 2. Create the customer account + membership + signal + provisional group atomically.
  //    On a duplicate/ambiguous business identity the RPC HOLDS (returns NULL, no
  //    error) WITHOUT creating an account — the Auth user is kept for Admin
  //    resolution (pending verification). On a real error the orphaned Auth user
  //    is cleaned up and a generic 500 is returned.
  try {
    const admin = getAdmin();
    const { data, error } = await admin.rpc('create_customer_account_at_signup', {
      p_user_id: userId,
      p_company_name: typeof companyName === 'string' ? companyName.trim() : '',
      p_user_email: authData.user.email,
      p_full_name: fullNameValue,
    });
    if (error) {
      throw error;
    }
    if (!data) {
      // held for Admin verification — no account created; keep the Auth user
      return json(202, { ok: true, status: 'pending_verification' });
    }
    return json(201, { ok: true, needsConfirmation: Boolean(authData.session === null), accountId: data });
  } catch (err) {
    console.error('[signup] customer account creation failed', err);
    // Recovery: the Auth user was created but the customer account was not.
    // The RPC is atomic (all customer tables roll back on error), so the only
    // leftover is the Auth user. Remove it so the signup is clean and the email
    // is reusable; if cleanup itself fails, log and still return a clear error.
    try {
      const admin = getAdmin();
      await admin.auth.admin.deleteUser(userId);
    } catch (cleanupErr) {
      console.error('[signup] orphaned auth user cleanup failed', cleanupErr);
    }
    return json(500, { error: 'Could not create the customer account. Please try again.' });
  }
}
