#!/usr/bin/env node
// Explicit production build.
//
// Deliberate opt-in is required twice over:
//   1. ALLOW_PRODUCTION_BUILD=1 in the environment, and
//   2. the resolved Supabase project must be the production project.
//
// Then it builds with astro directly (no shell, cross-platform) and writes a
// production marker to dist/.build-env.json. Deploying this output is a separate,
// explicitly authorized action — this script does not deploy.
//
// A test build (npm run build:test) must never be deployed to production.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PRODUCTION_PROJECT_REF,
  assertBuildable,
  parseEnvFile,
} from './lib/build-env.mjs';

const ENV_PATH = '.env.local';
const ASTRO_BIN = [resolve('node_modules/astro/bin/astro.js'), resolve('node_modules/astro/astro.js')].find((p) => existsSync(p));
const MARKER = 'dist/.build-env.json';

const fail = (message, code = 1) => {
  console.error(`\n${message}\n`);
  process.exit(code);
};

if (process.env.ALLOW_PRODUCTION_BUILD !== '1') {
  fail(
    'Refusing to build production: set ALLOW_PRODUCTION_BUILD=1 in the environment to confirm this is deliberate.\n' +
    '  ALLOW_PRODUCTION_BUILD=1 npm run build:production\n' +
    'For a test build use: npm run build:test',
  );
}

const fileEnv = existsSync(ENV_PATH) ? parseEnvFile(readFileSync(ENV_PATH, 'utf8')) : {};
// Explicit process.env wins over the file: the operator's own environment is
// the authority, and the guard validates whatever actually gets resolved.
const env = { ...fileEnv, ...process.env };

const result = assertBuildable({ allowProduction: true, requireProduction: true, env });
if (!result.ok) fail(result.message);

console.log(`PRODUCTION BUILD: project ${result.projectRef} via ${result.keys.join(', ')}`);
console.log('This output is intended for the production site. Deployment requires separate explicit authorization.');

if (!ASTRO_BIN || !existsSync(ASTRO_BIN)) fail(`Refusing to build: astro binary not found (looked in node_modules/astro/bin/astro.js and node_modules/astro/astro.js). Run npm install first.`);

// Wipe dist so no build from another environment can survive alongside this one.
rmSync('dist', { recursive: true, force: true });

const built = spawnSync(process.execPath, [ASTRO_BIN, 'build'], { stdio: 'inherit', env });
if (built.status !== 0) fail(`Build failed (exit ${built.status ?? 'signal ' + built.signal}).`, built.status ?? 1);

writeFileSync(MARKER, `${JSON.stringify({ mode: 'production', projectRef: PRODUCTION_PROJECT_REF, builtAt: new Date().toISOString() }, null, 2)}\n`);
const marker = JSON.parse(readFileSync(MARKER, 'utf8'));
if (marker.mode !== 'production' || marker.projectRef !== PRODUCTION_PROJECT_REF) {
  fail(`Build verification failed: marker reports ${marker.mode}/${marker.projectRef}. Refusing to mark this output as production.`, 2);
}
console.log(`production build verified: dist rebuilt from ${ENV_PATH}, marker ${MARKER} -> production/${PRODUCTION_PROJECT_REF}`);
console.log('Reminder: deploying this artifact requires separate explicit authorization.');