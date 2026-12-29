#!/usr/bin/env node
// Build guard: refuses to compile when the resolved Supabase project is production.
//
// Wired as npm's `prebuild` lifecycle, so `npm run build` exits non-zero before
// astro starts. The production path is explicit:
//   ALLOW_PRODUCTION_BUILD=1 npm run build:production
// which runs scripts/build-production.mjs (validates, then builds).
//
// Never prints key values — only project refs and the env keys that produced them.

import { assertBuildable } from './lib/build-env.mjs';

const allowProduction = process.argv.includes('--allow-production')
  || process.env.MERIDIAN_ALLOW_PRODUCTION_BUILD === '1';

const result = assertBuildable({ allowProduction });

if (!result.ok) {
  console.error(`\nbuild blocked: ${result.message}\n`);
  if (result.reason === 'production') {
    console.error('  test build:        npm run build:test');
    console.error('  production build:  ALLOW_PRODUCTION_BUILD=1 npm run build:production');
    console.error('  (a test-project build must never be deployed to production)\n');
  } else if (result.reason === 'not-production') {
    console.error('  use:               npm run build:test\n');
  }
  process.exit(1);
}

console.log(`build environment: ${result.isProduction ? 'PRODUCTION' : 'test'} project ${result.projectRef} (${result.keys.join(', ')})`);
if (result.isProduction) {
  console.log('warning: production build — deploying requires separate explicit authorization');
}