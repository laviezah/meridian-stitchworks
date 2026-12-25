// Pure Supabase connection-URL helpers (testable, no side effects, no secrets).
//
// REST URL:    <project_ref>.supabase.co
// Pooler URL:  postgres.<project_ref>:<password>@<regional-pooler-host>:6543/postgres
//              (project ref is in the USERNAME, not the host)
// Direct:      db.<project_ref>.supabase.co
// Anything unrecognized returns null so callers can fail closed.

const SUPABASE_CO = '.supabase.co';

export function projectRefFromSupabase(url) {
  try {
    const host = new URL(String(url)).hostname;
    if (host.endsWith(SUPABASE_CO) && !host.includes('pooler')) {
      return host.slice(0, -SUPABASE_CO.length) || null;
    }
    return null;
  } catch {
    return null;
  }
}

export function projectRefFromPostgres(url, username) {
  try {
    const u = new URL(String(url));
    const host = u.hostname;
    // Direct: db.<project_ref>.supabase.co
    if (host.startsWith('db.') && host.endsWith(SUPABASE_CO)) {
      return host.slice(3, -SUPABASE_CO.length) || null;
    }
    // Shared pooler: username postgres.<project_ref>
    const uname = decodeURIComponent(String(username || ''));
    const m = uname.match(/^postgres\.([^@]+)$/);
    if (m) return m[1];
    // Fallback: host embeds the ref (still validated, never regional-only)
    const dm = host.match(/^([a-z0-9]{20})\.(?:pooler\.)?supabase\.co$/);
    if (dm) return dm[1];
    return null;
  } catch {
    return null;
  }
}

export function sessionPoolUsername(sessionPoolUrl) {
  try {
    return decodeURIComponent(new URL(String(sessionPoolUrl)).username);
  } catch {
    return '';
  }
}