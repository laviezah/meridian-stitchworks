// Shared test environment loader.
//
// Local development: values are loaded from .env.local (git-ignored).
// CI: secrets are injected directly into the process environment by the workflow,
// so this file must NOT override them and must NOT require .env.local to exist.
//
// Rules:
//  - If SUPABASE_URL is already present in process.env (CI), leave it and the
//    other secrets untouched and do not read .env.local at all.
//  - Otherwise, parse .env.local (if present) into process.env for local runs.
// This keeps the test scripts identical locally and in CI without a local env file.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

const supabaseUrl = process.env.SUPABASE_URL;
if (!supabaseUrl) {
  try {
    const parsed = parseEnvFile(readFileSync(resolve(process.cwd(), '.env.local'), 'utf8'));
    for (const [key, value] of Object.entries(parsed)) {
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // No .env.local and no CI env: the caller will fail fast with a clear message.
  }
}
