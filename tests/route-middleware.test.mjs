// Route/middleware routing test (Round 52 final closure).
// Uses the real dev server + the app's own /api/auth/login (which sets cookies via
// @supabase/ssr). Verifies narrow role routing:
//   Support -> /manager/release/ 200; /manager/ and /production/ redirected
//   Manager -> /manager/release/ redirected; Production -> /manager/release/ redirected
//   Anonymous -> login redirect for all protected routes
// Run against meridian-test only.
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

// Load .env.test.local (test Supabase project) — never .env.local (prod).
if (fs.existsSync('.env.test.local')) {
  for (const line of fs.readFileSync('.env.test.local', 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) process.env[key] = val;
  }
}

const BASE = 'http://127.0.0.1:4321';
const T = 'r52-route-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const results = [];
function rec(name, expected, got) {
  const pass = expected === got;
  results.push({ name, expected, got, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  (expected=${JSON.stringify(expected)} got=${JSON.stringify(got)})`);
}

const server = spawn(process.execPath, [path.resolve('node_modules/astro/astro.js'), 'dev', '--port', '4321', '--host', '127.0.0.1'], {
  cwd: path.resolve('.'),
  env: { ...process.env },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', () => {});
server.stderr.on('data', () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const res = await fetch(BASE + '/'); if (res.status < 500) return true; } catch {}
    await sleep(500);
  }
  return false;
}

// Login via the app API and capture the Set-Cookie header(s).
async function login(email) {
  const res = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'TestPass123!' }),
    redirect: 'manual',
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  // combine into a single Cookie header
  const cookieHeader = setCookie.map((c) => c.split(';')[0]).join('; ');
  return { ok: res.ok, status: res.status, cookie: cookieHeader };
}

async function get(path, cookieHeader) {
  const res = await fetch(BASE + path, { headers: cookieHeader ? { cookie: cookieHeader } : {}, redirect: 'manual' });
  return { status: res.status, location: res.headers.get('location') || '' };
}

const isRedirect = (r) => r.status >= 300 && r.status < 400;

let serverReady = false;
try {
  serverReady = await waitForServer();
  if (!serverReady) throw new Error('dev server did not start');
  console.log('dev server ready');

  const admin = (await import('@supabase/supabase-js')).createClient(
    process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } },
  );
  const mk = async (email) => {
    const { data, error } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
    if (error && /already/i.test(error.message)) {
      const { data: l } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      return l.users.find((x) => x.email === email).id;
    }
    if (error) throw error;
    return data.user.id;
  };
  const ensureStaff = async (userId, display, roleKey) => {
    const profileId = crypto.randomUUID();
    await admin.from('profiles').upsert({ id: userId, email: U(display) });
    await admin.from('staff_profiles').upsert({ id: profileId, profile_id: userId, display_name: display, status: 'active' });
    const role = await admin.from('system_roles').select('id').eq('key', roleKey).single();
    await admin.from('user_role_assignments').insert({ profile_id: userId, role_id: role.data.id, granted_at: new Date().toISOString() });
  };

  const supId = await mk(U('suproute'));
  const mgrId = await mk(U('mgrroute'));
  const prodId = await mk(U('prodroute'));
  await ensureStaff(supId, 'route-sup', 'support');
  await ensureStaff(mgrId, 'route-mgr', 'manager');
  await ensureStaff(prodId, 'route-prod', 'production');

  const sup = await login(U('suproute'));
  const mgr = await login(U('mgrroute'));
  const prod = await login(U('prodroute'));
  rec('login Support', true, sup.ok);
  rec('login Manager', true, mgr.ok);
  rec('login Production', true, prod.ok);

  // Support can access /manager/release/
  const supRelease = await get('/manager/release/', sup.cookie);
  rec('Support can access /manager/release/ (200)', 200, supRelease.status);

  // Support is redirected from /manager/ (index is Manager-only)
  const supMgr = await get('/manager/', sup.cookie);
  rec('Support redirected from /manager/ (not 200)', 'redirect', isRedirect(supMgr) ? 'redirect' : supMgr.status === 200 ? '200' : 'other');

  // Support is redirected from /production/ (production+leader only)
  const supProd = await get('/production/', sup.cookie);
  rec('Support redirected from /production/ (not 200)', 'redirect', isRedirect(supProd) ? 'redirect' : supProd.status === 200 ? '200' : 'other');

  // Manager is redirected from /manager/release/ (Support-only)
  const mgrRelease = await get('/manager/release/', mgr.cookie);
  rec('Manager redirected from /manager/release/ (not 200)', 'redirect', isRedirect(mgrRelease) ? 'redirect' : mgrRelease.status === 200 ? '200' : 'other');

  // Production is redirected from /manager/release/
  const prodRelease = await get('/manager/release/', prod.cookie);
  rec('Production redirected from /manager/release/ (not 200)', 'redirect', isRedirect(prodRelease) ? 'redirect' : prodRelease.status === 200 ? '200' : 'other');

  // Manager can access /manager/
  const mgrHome = await get('/manager/', mgr.cookie);
  rec('Manager can access /manager/ (200)', 200, mgrHome.status);

  // Production can access /production/
  const prodHome = await get('/production/', prod.cookie);
  rec('Production can access /production/ (200)', 200, prodHome.status);

  // Anonymous -> login redirect for /manager/release/
    const anon = await get('/manager/release/', '');
    rec('Anonymous redirected from /manager/release/ to login', 'redirect', isRedirect(anon) ? 'redirect' : anon.status === 200 ? '200' : 'other');

    // No trailing slash (astro trailingSlash:'ignore' serves these): the guard
    // must still protect them (Round 74 H1 normalization).
    const anonPortal = await get('/portal', '');
    rec('Anonymous redirected from /portal (no slash) to login', 'redirect', isRedirect(anonPortal) ? 'redirect' : anonPortal.status === 200 ? '200' : 'other');
    const anonAdmin = await get('/admin', '');
    rec('Anonymous redirected from /admin (no slash) to login', 'redirect', isRedirect(anonAdmin) ? 'redirect' : anonAdmin.status === 200 ? '200' : 'other');
    const anonMgr = await get('/manager', '');
    rec('Anonymous redirected from /manager (no slash) to login', 'redirect', isRedirect(anonMgr) ? 'redirect' : anonMgr.status === 200 ? '200' : 'other');
    const anonProd = await get('/production', '');
    rec('Anonymous redirected from /production (no slash) to login', 'redirect', isRedirect(anonProd) ? 'redirect' : anonProd.status === 200 ? '200' : 'other');
    const mgrNoSlash = await get('/manager', mgr.cookie);
    rec('Manager can access /manager (no slash) 200', 200, mgrNoSlash.status);
    const supReleaseNoSlash = await get('/manager/release', sup.cookie);
    rec('Support can access /manager/release (no slash) 200', 200, supReleaseNoSlash.status);
    const mgrReleaseNoSlash = await get('/manager/release', mgr.cookie);
    rec('Manager redirected from /manager/release (no slash)', 'redirect', isRedirect(mgrReleaseNoSlash) ? 'redirect' : mgrReleaseNoSlash.status === 200 ? '200' : 'other');
    const mgrProdNoSlash = await get('/production', mgr.cookie);
    rec('Manager redirected from /production (no slash)', 'redirect', isRedirect(mgrProdNoSlash) ? 'redirect' : mgrProdNoSlash.status === 200 ? '200' : 'other');

    // Cleanup
  for (const id of [supId, mgrId, prodId]) {
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
} catch (e) {
  console.error('ROUTE TEST ERROR:', e.message);
  process.exitCode = 1;
} finally {
  server.kill();
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\nSUMMARY: ${results.length - failed}/${results.length} passed.`);
  if (failed > 0 || process.exitCode === 1) process.exitCode = 1;
}
