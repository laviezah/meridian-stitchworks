// Shared build-environment resolution for the Meridian Stitchworks build guard.
//
// Rules:
//  * process.env wins over .env files (same precedence Vite/astro uses at build time).
//  * .env.local is read, then .env (later files override earlier ones).
//  * Only the four connection/reference keys are read; values are never logged.
//  * Every reference is resolved so a mixed environment (test REST + production
//    DATABASE_URL) is refused instead of silently building against one of them.

import { existsSync, readFileSync } from 'node:fs';

export const PRODUCTION_PROJECT_REF = 'vluuyfwxyeswwrvdwoiw';

const URL_KEYS = [
  'SUPABASE_URL',
  'PUBLIC_SUPABASE_URL',
  'SUPABASE_SESSION_POOL_URL',
  'DATABASE_URL',
];

const ENV_FILES = ['.env.local', '.env'];

export function parseEnvFile(text) {
  const out = {};
  for (const raw of String(text).split('\n')) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice('export '.length).trim();
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

export function loadBuildEnv() {
  const fromFiles = {};
  for (const file of ENV_FILES) {
    if (!existsSync(file)) continue;
    Object.assign(fromFiles, parseEnvFile(readFileSync(file, 'utf8')));
  }
  const env = { ...fromFiles };
  for (const key of Object.keys(process.env)) {
    if (URL_KEYS.includes(key)) env[key] = process.env[key];
  }
  return env;
}

// Accepts https://<ref>.supabase.co, db.<ref>.supabase.co and postgresql
// connection strings of either host form. Returns a lowercase ref or null.
export function projectRefFromUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const match = /(?:^|[@/])(?:db\.)?([a-z0-9]{20,})\.supabase\.co/i.exec(value);
  return match ? match[1].toLowerCase() : null;
}

export function resolveProjectRefs(env = loadBuildEnv()) {
  const refs = new Map();
  for (const key of URL_KEYS) {
    const ref = projectRefFromUrl(env[key]);
    if (ref) refs.set(key, ref);
  }
  return refs;
}

/**
 * Decide whether a build may proceed.
 *
 * @param {object} [options]
 * @param {boolean} [options.allowProduction] deliberate opt-in for a production build
 * @param {boolean} [options.requireProduction] assert the target is production
 * @param {Record<string,string|undefined>} [options.env] override the resolved env
 * @returns {{ok:boolean, reason?:string, projectRef?:string, keys?:string[], isProduction?:boolean, message:string}}
 */
export function assertBuildable(options = {}) {
  const { allowProduction = false, requireProduction = false, env } = options;
  const resolved = resolveProjectRefs(env ?? loadBuildEnv());
  const entries = [...resolved.entries()];

  if (entries.length === 0) {
    return {
      ok: false,
      reason: 'missing',
      message:
        'Could not resolve a Supabase project reference. Set SUPABASE_URL, PUBLIC_SUPABASE_URL, ' +
        'SUPABASE_SESSION_POOL_URL or DATABASE_URL (or a .env.local/.env file) before building.',
    };
  }

  const distinct = new Set(entries.map(([, ref]) => ref));
  if (distinct.size > 1) {
    const list = entries.map(([key, ref]) => `${key}=${ref}`).join(', ');
    return {
      ok: false,
      reason: 'mismatch',
      message: `Resolved Supabase references disagree (${list}). Refusing to build a mixed environment.`,
    };
  }

  const [key, projectRef] = entries[0];
  const isProduction = projectRef === PRODUCTION_PROJECT_REF;

  if (isProduction && !allowProduction) {
    return {
      ok: false,
      reason: 'production',
      projectRef,
      keys: entries.map(([k]) => k),
      message:
        `Refusing to build: the resolved Supabase project is PRODUCTION (${projectRef}, via ${key}). ` +
        'A build would ship production credentials into dist/.',
    };
  }

  if (requireProduction && !isProduction) {
    return {
      ok: false,
      reason: 'not-production',
      projectRef,
      keys: entries.map(([k]) => k),
      message: `Refusing to build production: the resolved Supabase project is ${projectRef}, not the production project.`,
    };
  }

  return { ok: true, projectRef, keys: entries.map(([k]) => k), isProduction };
}