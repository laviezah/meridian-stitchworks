import { defineMiddleware } from 'astro:middleware';
import { createSupabaseServerClient } from './lib/supabase/server';
import { getSession, hasRole, type AppRole } from './lib/auth/session';

const PROTECTED_ROUTES: Record<string, AppRole[]> = {
  '/portal/': ['customer'],
  '/manager/': ['manager', 'support'],
  '/production/': ['production', 'leader', 'support'],
  '/admin/': ['admin'],
};

const isProtected = (pathname: string) =>
  Object.keys(PROTECTED_ROUTES).some((p) => pathname === p || pathname.startsWith(p));

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;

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
  const allowed = PROTECTED_ROUTES[Object.keys(PROTECTED_ROUTES).find((p) => pathname === p || pathname.startsWith(p))!];
  const ok = allowed.some((r) => hasRole(ctx, r));
  if (!ok) {
    // A signed-in user on the wrong realm: send them to their own surface.
    const own = ctx.roles.includes('admin')
      ? '/admin/'
      : ctx.roles.includes('manager') || ctx.roles.includes('support')
        ? '/manager/'
        : ctx.roles.includes('production')
          ? '/production/'
          : '/portal/';
    return context.redirect(own);
  }

  context.locals.user = ctx.user;
  context.locals.roles = ctx.roles;
  return next();
});
