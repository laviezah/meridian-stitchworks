// Shared test environment loader — fail-closed.
//
// Rules:
//  1. Prefer `.env.test.local` (the dedicated isolated test project).
//  2. NEVER silently fall back to `.env.local` for database-mutating tests.
//     `.env.local` points at production and must not be auto-loaded.
//  3. Fail closed if no isolated test URL and required credentials are available.
//  4. Reject the production project reference whether supplied through the
//     process environment, `.env.test.local`, or CI.
//  5. Validate that SUPABASE_SESSION_POOL_URL targets the same project as
//     SUPABASE_URL (REST must not point at test while PostgreSQL targets prod).
//  6. Never print secrets.
//
// CI: the workflow injects the test project into the process environment and
// this file must NOT override it, and must NOT require `.env.test.local`.

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { projectRefFromSupabase, projectRefFromPostgres, sessionPoolUsername } from './url-refs.mjs';

const PRODUCTION_PROJECT_REF = 'vluuyfwxyeswwrvdwoiw';

function parseEnvFile(text) {
  const out = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z0-9_]+$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function loadFile(path) {
  try {
    return parseEnvFile(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function rejectProduction(url, source) {
  if (url && String(url).includes(PRODUCTION_PROJECT_REF)) {
    throw new Error(
      `Refusing to run the test suite against the PRODUCTION Supabase project ` +
      `(${PRODUCTION_PROJECT_REF}) from ${source}. Create .env.test.local with a ` +
      `dedicated test project and point SUPABASE_URL / SUPABASE_SESSION_POOL_URL ` +
      `at that test project.`,
    );
  }
}

// CI: process env wins; do not read .env.local at all.
if (process.env.SUPABASE_URL) {
  rejectProduction(process.env.SUPABASE_URL, 'process environment (CI)');
} else {
  // Prefer the isolated test file. If it exists, use it and do NOT fall back
  // to .env.local (which points at production).
  const testFile = resolve(process.cwd(), '.env.test.local');
  if (existsSync(testFile)) {
    for (const [key, value] of Object.entries(loadFile(testFile) ?? {})) {
      if (!(key in process.env)) process.env[key] = value;
    }
  } else {
    // No isolated test file: do NOT silently load .env.local. Fail closed for
    // database-mutating tests. (Tests that need a DB must provide one.)
    throw new Error(
      'No isolated test configuration: .env.test.local is missing. Create it ' +
      'with a dedicated test Supabase project (URL + publishable/secret keys + ' +
      'session-pool URL). Refusing to fall back to .env.local (production).',
    );
  }
}

const supabaseUrl = process.env.SUPABASE_URL;
const sessionPoolUrl = process.env.SUPABASE_SESSION_POOL_URL;

if (!supabaseUrl) {
  throw new Error('SUPABASE_URL is not set. Refusing to run database-mutating tests.');
}
if (!sessionPoolUrl) {
  throw new Error('SUPABASE_SESSION_POOL_URL is not set. Refusing to run database-mutating tests.');
}

rejectProduction(supabaseUrl, '.env.test.local / process environment');
rejectProduction(sessionPoolUrl, '.env.test.local / process environment');

// Cross-check: REST and PostgreSQL must resolve to the SAME project.
// Pooler ref comes from the URL username (postgres.<ref>), not a separate var.
const restProject = projectRefFromSupabase(supabaseUrl);
const poolProject = projectRefFromPostgres(sessionPoolUrl, sessionPoolUsername(sessionPoolUrl));
if (!restProject) throw new Error('Could not extract project reference from SUPABASE_URL. Refusing to run.');
if (!poolProject) throw new Error('Could not extract project reference from SUPABASE_SESSION_POOL_URL (expected postgres.<ref> or db.<ref>.supabase.co). Refusing to run.');
if (restProject !== poolProject) {
  throw new Error(
    `SUPABASE_URL (${restProject}) and SUPABASE_SESSION_POOL_URL (${poolProject}) ` +
    `target different projects. Refusing to run: REST must match the session pool.`,
  );
}