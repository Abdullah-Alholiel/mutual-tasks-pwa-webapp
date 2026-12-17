// ============================================================================
// Shared helper: server-side handle resolution for username sign-in (D-102)
// ============================================================================
// Deno-free by design so it runs directly under vitest (same pattern as
// _shared/email-delivery.ts). The browser must NEVER read the users table
// before a session exists: the handle → email resolution happens here, on
// the server, with the service-role client. The resolved email never leaves
// this module's call path into the response.
//
// Contract (brief momentum-signin-handle-lookup-brief.md, D-102):
// - Handles are stored UNIQUE, possibly mixed-case, with or without a
//   leading '@' (legacy rows carry the @). Matching is case-insensitive.
// - isValidLoginHandle: a signed-out caller's input is accepted only in the
//   same shape the sign-up form produces: @ + [a-zA-Z0-9_]{2,29} (with or
//   without the @ prefix). Anything else is rejected BEFORE any DB call.
// - NEUTRAL_LOGIN_MESSAGE: the response for a handle request is
//   byte-identical whether or not the handle exists (no user-not-found
//   oracle, no email in the response).
// ============================================================================

/** The neutral success body for a login request that resolved (or didn't). */
export const NEUTRAL_LOGIN_MESSAGE = 'If that account exists, a sign-in link is on its way';

/** Same shape the client-side validateHandleFormat enforces (minus the required @). */
const HANDLE_RE = /^@?[a-zA-Z0-9_]{2,29}$/;

/**
 * Validate a handle as typed on the sign-in screen.
 * Accepts 'alice', '@alice'; rejects '', emails, spaces, over-long input.
 */
export function isValidLoginHandle(handle: string): boolean {
  if (!handle || typeof handle !== 'string') return false;
  return HANDLE_RE.test(handle.trim());
}

/**
 * Normalize a handle for matching: trim, lowercase, strip a leading '@'
 * (matches db.users.getByHandle semantics; DB comparison is done with two
 * ilike arms so legacy '@'-prefixed rows still match).
 */
export function normalizeHandle(handle: string): string {
  const trimmed = (handle ?? '').trim();
  return (trimmed.startsWith('@') ? trimmed.slice(1) : trimmed).toLowerCase();
}

/**
 * Escape PostgREST pattern-syntax characters for use inside an ilike arm.
 * Without this, `_` in a typed handle acts as a single-char wildcard:
 * the lookup for `a_b` would also match `axb` (D-113 item 1). `a_b` shape
 * inputs never reach here without passing isValidLoginHandle first, but
 * `_` IS legal inside a handle, so the pattern must escape it.
 * `,` `(` `)` are also escaped: they are PostgREST or()-list delimiters, so
 * a future caller passing UNVALIDATED input cannot inject extra arms (D-113
 * reviewer F3 — defense in depth; today's callers pre-validate).
 */
export function escapeIlikePattern(pattern: string): string {
  return pattern.replace(/([%_,()\\])/g, '\\$1');
}

/**
 * Resolve a handle to the user using the SERVICE client.
 * Returns { id, email, name } or null when no user matches.
 * Case-insensitive both ways (plain + legacy '@' prefix); the pattern is
 * escaped so `_` in the typed handle matches literally, not as a wildcard.
 * A DB error is logged server-side and returns null (neutral response
 * downstream — never an error body that could act as an oracle).
 */
export async function resolveHandleToEmail(
  supabase: {
    from: (table: string) => any;
  },
  handle: string,
): Promise<{ id: number | string; email: string; name: string | null } | null> {
  const normalized = normalizeHandle(handle);
  if (!normalized) return null;

  const pattern = escapeIlikePattern(normalized);

  const { data, error } = await supabase
    .from('users')
    .select('id, email, name')
    .or(`handle.ilike.${pattern},handle.ilike.@${pattern}`)
    .limit(1)
    .maybeSingle();

  if (error) {
    // Transient DB outage must not look like a crash: log server-side,
    // answer neutral (the caller returns the standard no-oracle 200).
    console.error('resolveHandleToEmail: users query failed:', error);
    return null;
  }
  if (!data) return null;
  return {
    id: data.id as number | string,
    email: data.email as string,
    name: (data.name as string | null) ?? null,
  };
}
