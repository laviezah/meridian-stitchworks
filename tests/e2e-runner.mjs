#!/usr/bin/env node
/**
 * e2e-runner.mjs - Comprehensive Meridian Stitchworks E2E Test Suite CLI Runner
 *
 * Executes test tiers individually or as a unified full regression test run.
 * Usage:
 *   node tests/e2e-runner.mjs                  (runs all 4 tiers)
 *   node tests/e2e-runner.mjs --tier=all       (runs all 4 tiers)
 *   node tests/e2e-runner.mjs --tier=1         (runs Tier 1: Feature Coverage)
 *   node tests/e2e-runner.mjs --tier=2         (runs Tier 2: Boundary & Stress)
 *   node tests/e2e-runner.mjs --tier=3         (runs Tier 3: Combinations)
 *   node tests/e2e-runner.mjs --tier=4         (runs Tier 4: Scenarios)
 *   node tests/e2e-runner.mjs --verbose        (shows full TAP output)
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// Definition of test tiers
const TIERS = [
  {
    tier: 1,
    name: 'Feature Coverage',
    file: 'tests/tier1-features.test.mjs',
    expectedSuites: 16,
    expectedTests: 80,
  },
  {
    tier: 2,
    name: 'Boundary & Stress Cases',
    file: 'tests/tier2-boundaries.test.mjs',
    expectedSuites: 5,
    expectedTests: 25,
  },
  {
    tier: 3,
    name: 'Cross-Feature Combinations',
    file: 'tests/tier3-combinations.test.mjs',
    expectedSuites: 4,
    expectedTests: 20,
  },
  {
    tier: 4,
    name: 'Real-World User Scenarios',
    file: 'tests/tier4-scenarios.test.mjs',
    expectedSuites: 3,
    expectedTests: 15,
  },
];

// CLI argument parsing
const args = process.argv.slice(2);
let selectedTier = 'all';
let verbose = false;

for (const arg of args) {
  if (arg.startsWith('--tier=')) {
    selectedTier = arg.split('=')[1].toLowerCase().trim();
  } else if (arg === '-v' || arg === '--verbose') {
    verbose = true;
  }
}

const tiersToRun = selectedTier === 'all'
  ? TIERS
  : TIERS.filter(t => String(t.tier) === selectedTier);

if (tiersToRun.length === 0) {
  console.error(`[ERROR] Unknown tier specified: "${selectedTier}". Valid options: 1, 2, 3, 4, all`);
  process.exit(1);
}

console.log('================================================================================');
console.log('                 MERIDIAN STITCHWORKS - E2E TEST RUNNER                         ');
console.log('================================================================================');
console.log(`Execution Mode: Tier ${selectedTier.toUpperCase()}`);
console.log(`Targeting ${tiersToRun.length} tier(s) | Node ${process.version}`);
console.log('--------------------------------------------------------------------------------\n');

const results = [];
let allPassed = true;

for (const t of tiersToRun) {
  const filePath = path.join(projectRoot, t.file);
  process.stdout.write(`Running Tier ${t.tier}: ${t.name}... `);

  const start = Date.now();
  const child = spawnSync(process.execPath, ['--test', filePath], {
    cwd: projectRoot,
    encoding: 'utf-8',
    env: { ...process.env, NODE_ENV: 'test' },
  });
  const elapsed = Date.now() - start;

  const stdout = child.stdout || '';
  const stderr = child.stderr || '';
  const output = stdout + '\n' + stderr;

  // Parse TAP output summaries
  const testsMatch = output.match(/# tests\s+(\d+)/);
  const suitesMatch = output.match(/# suites\s+(\d+)/);
  const passMatch = output.match(/# pass\s+(\d+)/);
  const failMatch = output.match(/# fail\s+(\d+)/);
  const durationMatch = output.match(/# duration_ms\s+([\d.]+)/);

  const testsCount = testsMatch ? parseInt(testsMatch[1], 10) : 0;
  const suitesCount = suitesMatch ? parseInt(suitesMatch[1], 10) : 0;
  const passCount = passMatch ? parseInt(passMatch[1], 10) : 0;
  const failCount = failMatch ? parseInt(failMatch[1], 10) : 0;
  const durationMs = durationMatch ? parseFloat(durationMatch[1]) : elapsed;

  const passed = child.status === 0 && failCount === 0 && passCount > 0;
  if (!passed) allPassed = false;

  results.push({
    tier: t.tier,
    name: t.name,
    file: t.file,
    suites: suitesCount,
    tests: testsCount,
    passed: passCount,
    failed: failCount,
    durationMs,
    status: passed ? 'PASS' : 'FAIL',
    rawOutput: output,
  });

  if (passed) {
    console.log(`PASS (${passCount}/${testsCount} tests, ${(durationMs / 1000).toFixed(2)}s)`);
  } else {
    console.log(`FAIL (${failCount} failures, ${(durationMs / 1000).toFixed(2)}s)`);
  }

  if (verbose || !passed) {
    console.log('\n--- Output for ' + t.name + ' ---');
    console.log(output.trim());
    console.log('-------------------------------------------\n');
  }
}

// Print Executive Summary Table
console.log('\n================================================================================');
console.log('                        EXECUTIVE RESULTS SUMMARY                               ');
console.log('================================================================================');
console.log(
  'Tier  Name                          Suites  Tests   Pass   Fail   Status   Duration'
);
console.log(
  '--------------------------------------------------------------------------------'
);

let totalSuites = 0;
let totalTests = 0;
let totalPass = 0;
let totalFail = 0;
let totalDurationMs = 0;

for (const r of results) {
  totalSuites += r.suites;
  totalTests += r.tests;
  totalPass += r.passed;
  totalFail += r.failed;
  totalDurationMs += r.durationMs;

  const tierCol = String(r.tier).padEnd(5);
  const nameCol = r.name.padEnd(28);
  const suitesCol = String(r.suites).padStart(6);
  const testsCol = String(r.tests).padStart(7);
  const passCol = String(r.passed).padStart(6);
  const failCol = String(r.failed).padStart(6);
  const statusCol = r.status.padStart(8);
  const durCol = `${(r.durationMs / 1000).toFixed(2)}s`.padStart(10);

  console.log(`${tierCol} ${nameCol} ${suitesCol} ${testsCol} ${passCol} ${failCol} ${statusCol} ${durCol}`);
}

console.log(
  '--------------------------------------------------------------------------------'
);
const summaryName = 'TOTALS'.padEnd(28);
const sumSuites = String(totalSuites).padStart(6);
const sumTests = String(totalTests).padStart(7);
const sumPass = String(totalPass).padStart(6);
const sumFail = String(totalFail).padStart(6);
const sumStatus = (allPassed ? 'ALL PASS' : 'FAILED').padStart(8);
const sumDur = `${(totalDurationMs / 1000).toFixed(2)}s`.padStart(10);
console.log(`      ${summaryName} ${sumSuites} ${sumTests} ${sumPass} ${sumFail} ${sumStatus} ${sumDur}`);
console.log('================================================================================');

if (allPassed) {
  console.log(`\n🎉 SUCCESS: All ${totalTests} E2E tests across ${results.length} tier(s) PASSED cleanly!`);
  console.log('Brand Position: US registered trade company with domestic support & verified capabilities.\n');
  process.exit(0);
} else {
  console.error(`\n❌ REGRESSION DETECTED: ${totalFail} test(s) failed. See logs above for details.\n`);
  process.exit(1);
}
