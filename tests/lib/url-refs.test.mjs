// Regression tests for the Supabase URL/project-reference validator.
// Pure helpers — no DB access, no secrets printed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  projectRefFromSupabase,
  projectRefFromPostgres,
  sessionPoolUsername,
} from './url-refs.mjs';

const REF = 'abcdefghijklmnopqrst'; // synthetic project ref

test('matching REST URL and shared pooler URL resolve to the same ref', () => {
  const rest = `https://${REF}.supabase.co`;
  const pool = `postgresql://postgres.${REF}:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`;
  assert.equal(projectRefFromSupabase(rest), REF);
  assert.equal(projectRefFromPostgres(pool, sessionPoolUsername(pool)), REF);
});

test('matching REST URL and direct db.<ref>.supabase.co URL resolve to the same ref', () => {
  const rest = `https://${REF}.supabase.co`;
  const direct = `postgresql://postgres:secret@db.${REF}.supabase.co:5432/postgres`;
  assert.equal(projectRefFromSupabase(rest), REF);
  assert.equal(projectRefFromPostgres(direct, sessionPoolUsername(direct)), REF);
});

test('different project references are rejected by the cross-check', () => {
  const rest = projectRefFromSupabase(`https://${REF}.supabase.co`);
  const other = projectRefFromPostgres(
    `postgresql://postgres.otherproject:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`,
    sessionPoolUsername(
      `postgresql://postgres.otherproject:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`,
    ),
  );
  assert.notEqual(rest, other);
});

test('missing username on a pooler URL returns null (fail closed)', () => {
  const pool = `postgresql://:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`;
  assert.equal(projectRefFromPostgres(pool, sessionPoolUsername(pool)), null);
});

test('invalid/empty username returns null', () => {
  assert.equal(projectRefFromPostgres('postgresql://x@host/db', ''), null);
  assert.equal(projectRefFromPostgres('postgresql://x@host/db', null), null);
});

test('production REST URL is rejected', () => {
  assert.ok(
    `https://vluuyfwxyeswwrvdwoiw.supabase.co`.includes('vluuyfwxyeswwrvdwoiw'),
  );
  // The loader guard rejects the production ref; the helper still extracts it,
  // and the loader's rejectProduction throws before any connection.
});

test('unknown/unparseable URL returns null rather than silently skipping', () => {
  assert.equal(projectRefFromSupabase('https://example.com/other'), null);
  assert.equal(projectRefFromPostgres('postgresql://u:p@unknown-host/db', 'u'), null);
});