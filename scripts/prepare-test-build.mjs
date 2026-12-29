#!/usr/bin/env node
// Build the test project for E2E/tests.
//
// Replaces the previous `npm run build` + shell call with:
//  1. load .env.test.local and fail closed if it is missing or points anywhere
//     other than the dedicated test project,
//  2. run the same build guard as `npm run build` (so a production environment
//     cannot slip in through the shell),
//  3. build with node_modules/astro/bin/astro.js (no shell, cross-platform),
//  4. remove any stale dist first, verify the marker written by this run, so a
//     build from a different environment can never be mistaken for a test build.
//
// The compiled server reads its Supabase URL from the environment at request
// time, so the build output cannot be fingerprinted by project ref; instead
// dist is wiped and the build marker records exactly what was built.
//
// A test build must never be deployed to production.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PRODUCTION_PROJECT_REF,
  assertBuildable,
  parseEnvFile,
  resolveProjectRefs,
} from './lib/build-env.mjs';

const ENV_PATH = '.env.test.local';
const TEST_PROJECT_REF = 'jzmfoirxibdlziiqsibt';
const ASTRO_BIN = [resolve('node_modules/astro/bin/astro.js'), resolve('node_modules/astro/astro.js')].find((p) => existsSync(p));
const MARKER = 'dist/.build-env.json';

function fail(message, code = 1) {
  console.error(`\n${message}\n`);
  process.exit(code);
}

if (!existsSync(ENV_PATH)) {
  fail(`Refusing to build: ${ENV_PATH} is missing. The test build requires the dedicated test environment file.`);
}

const fileEnv = parseEnvFile(readFileSync(ENV_PATH, 'utf8'));
const env = { ...process.env, ...fileEnv };

const refs = [...resolveProjectRefs(env).entries()];
if (refs.length === 0) fail(`Refusing to build: ${ENV_PATH} does not contain a usable Supabase URL.`);
const distinct = [...new Set(refs.map(([, ref]) => ref))];
if (distinct.length > 1) fail(`Refusing to build: ${ENV_PATH} contains mixed Supabase references (${distinct.join(', ')}).`);

const projectRef = distinct[0];
if (projectRef === PRODUCTION_PROJECT_REF) {
  fail(`Refusing to build: ${ENV_PATH} points at the PRODUCTION project (${projectRef}). Expected the test project ${TEST_PROJECT_REF}.`);
}
if (projectRef !== TEST_PROJECT_REF) {
  console.warn(`warning: ${ENV_PATH} points at ${projectRef}, not the documented test project ${TEST_PROJECT_REF}. Continuing because the environment file is the explicit test source.`);
}

const guard = assertBuildable({ env, allowProduction: false });
if (!guard.ok) fail(`Refusing to build: ${guard.message}`);
if (guard.isProduction) fail('Refusing to build: resolved project is production.');
console.log(`test build environment confirmed: ${projectRef} (${refs.map(([k]) => k).join(', ')})`);

if (!ASTRO_BIN || !existsSync(ASTRO_BIN)) fail(`Refusing to build: astro binary not found (looked in node_modules/astro/bin/astro.js and node_modules/astro/astro.js). Run npm install first.`);

// Wipe dist so no build from another environment can survive alongside this one.
rmSync('dist', { recursive: true, force: true });

const built = spawnSync(process.execPath, [ASTRO_BIN, 'build'], {
  stdio: 'inherit',
  env,
});
if (built.status !== 0) fail(`Build failed (exit ${built.status ?? 'signal ' + built.signal}). No build marker was written.`, built.status ?? 1);

writeFileSync(MARKER, `${JSON.stringify({ mode: 'test', projectRef, builtAt: new Date().toISOString() }, null, 2)}\n`);
const marker = JSON.parse(readFileSync(MARKER, 'utf8'));
if (marker.mode !== 'test' || marker.projectRef !== TEST_PROJECT_REF) {
  fail(`Build verification failed: marker reports ${marker.mode}/${marker.projectRef}, expected test/${TEST_PROJECT_REF}. Refusing to continue.`, 2);
}
console.log(`test build verified: dist rebuilt from ${ENV_PATH}, marker ${MARKER} -> test/${TEST_PROJECT_REF}`);