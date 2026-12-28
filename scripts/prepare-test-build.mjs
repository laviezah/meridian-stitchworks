// Prepare a test-environment production build for E2E suites.
//
// Refuses to build/run against the production project and ensures dist/server
// carries the test project's Supabase configuration (the earlier E2E 401s came
// from a stale build made with the local/prod env).

import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const TEST_REF = 'jzmfoirxibdlziiqsibt';
const PROD_REF = 'vluuyfwxyeswwrvdwoiw';

function parseEnv(path) {
  const out = {};
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const envPath = resolve(ROOT, '.env.test.local');
if (!existsSync(envPath)) {
  console.error('Refusing: .env.test.local is missing.');
  process.exit(2);
}
const env = parseEnv(envPath);
const url = env.SUPABASE_URL ?? '';
const ref = /postgres\.([a-z0-9]+)/.exec(url)?.[1]
  ?? /db\.([a-z0-9]+)\.supabase.co/.exec(url)?.[1]
  ?? /https:\/\/([a-z0-9]+)\.supabase.co/.exec(url)?.[1];

if (ref !== TEST_REF) {
  console.error(`Refusing: .env.test.local points at ${ref ?? 'an unknown project'}, expected ${TEST_REF}.`);
  process.exit(2);
}
if (url.includes(PROD_REF)) {
  console.error('Refusing: production project reference detected.');
  process.exit(2);
}
if (!env.SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_SECRET_KEY) {
  console.error('Refusing: .env.test.local is missing Supabase keys.');
  process.exit(2);
}

console.log(`Test project confirmed: ${TEST_REF}`);

const build = spawnSync('npm', ['run', 'build'], {
  cwd: ROOT,
  shell: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, ...env },
});
if (build.status !== 0) {
  process.stderr.write(build.stdout ?? '');
  process.stderr.write(build.stderr ?? '');
  console.error('Build failed.');
  process.exit(build.status ?? 1);
}
console.log('Test-environment build complete.');