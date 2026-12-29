import { defineMiddleware } from 'astro:middleware';
import { createSupabaseServerClient } from './lib/supabase/server';
import { getSession, hasRole, type AppRole } from './lib/auth/session';

// Narrow role routing (Round 52 final closure):
//   /manager/release/ -> support only (dedicated workspace)
//   /manager/         -> manager only (other Manager routes)
//   /production/      -> production + leader only
//   /admin/           -> admin only
//   /portal/          -> customer only
// /manager/release/ must be matched BEFORE /manager/ (prefix ordering).
const PROTECTED_ROUTES: Record<string, AppRole[]> = {
  '/manager/release/': ['support'],
  '/manager/': ['manager'],
  '/production/': ['production', 'leader'],
  '/admin/': ['admin'],
  '/sales/': ['senior_sales'],
  '/portal/': ['customer'],
};

const isProtected = (pathname: string) => {
  // Normalize the trailing slash so "/portal" and "/portal/" are matched
  // identically (astro `trailingSlash: 'ignore'` serves both, but the prefix
  // map keys carry a trailing slash — without normalization "/portal" slipped
  // past the guard). Longest match wins via the ordered key list.
  const normalized = pathname !== '/' && !pathname.endsWith('/') ? pathname + '/' : pathname;
  return Object.keys(PROTECTED_ROUTES).some((p) => normalized === p || normalized.startsWith(p));
};

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;
  const normalized = pathname !== '/' && !pathname.endsWith('/') ? pathname + '/' : pathname;

  if (!isProtected(pathname)) {
    return next();
  }

  const supabase = createSupabaseServerClient(
    context.cookies,
    context.request.headers.get('cookie'),
  );
  const ctx = await getSession(supabase);

  if (!ctx.user) {
    const next = pathname + search;
    return context.redirect(`/login/?next=${encodeURIComponent(next)}`);
  }

  // Realm routing: only the matching surface may load for this role.
  const allowed = PROTECTED_ROUTES[Object.keys(PROTECTED_ROUTES).find((p) => normalized === p || normalized.startsWith(p))!];
  const ok = allowed.some((r) => hasRole(ctx, r));
  if (!ok) {
    // A signed-in user on the wrong realm: send them to their own surface.
    // Support goes to its dedicated release workspace, not the Manager home.
    const own = ctx.roles.includes('admin')
          ? '/admin/'
          : ctx.roles.includes('support')
            ? '/manager/release/'
            : ctx.roles.includes('manager')
              ? '/manager/'
              : ctx.roles.includes('production')
                ? '/production/'
                : ctx.roles.includes('leader')
                  ? '/production/'
                  : ctx.roles.includes('senior_sales')
                    ? '/sales/'
                    : '/portal/';
    return context.redirect(own);
  }

  context.locals.user = ctx.user;
  context.locals.roles = ctx.roles;
  return next();
});
