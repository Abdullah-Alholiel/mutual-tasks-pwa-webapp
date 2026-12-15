// ============================================================================
// send-email caller authorization (D-105 / D-20261203-09, step 1)
// ============================================================================
// send-email must accept ONLY requests whose Authorization header carries the
// service role key. Its only legitimate caller is auth-magic-link, which
// invokes it through a service-role supabase client (functions.invoke forwards
// that key as the Authorization header). Every other caller — the browser with
// the anon key, curl with nothing — gets 403.
//
// Deno-free by design (no Deno types at runtime, same pattern as
// email-delivery.ts) so vitest executes this file directly under Node and the
// edge function imports it by relative path.
//
// Timing: a plain === compare on a high-entropy secret is the accepted
// convention here (the key never leaves the server; network jitter dominates).
// ============================================================================

export const EMAIL_CALLER_FORBIDDEN =
  'Email service is restricted to the application server.';

export interface CallerAuthConfig {
  /** Expected service role key (env SUPABASE_SERVICE_ROLE_KEY). */
  serviceRoleKey: string;
  /**
   * The Authorization header exactly as received. supabase-js
   * functions.invoke sends the client's key as a bare `Bearer <key>` value.
   */
  authorizationHeader: string | null;
}

/**
 * True when the request carries the service role key as its Authorization.
 * Shape-tolerant on the prefix (bare value or `Bearer <key>`), strict on the
 * key itself. Missing env key or missing header both fail CLOSED (403), never
 * open.
 */
export function isAuthorizedEmailCaller(cfg: CallerAuthConfig): boolean {
  if (!cfg.serviceRoleKey) return false;
  const header = cfg.authorizationHeader;
  if (!header) return false;
  const bearerPrefix = 'bearer ';
  const raw = header.toLowerCase().startsWith(bearerPrefix)
    ? header.slice(bearerPrefix.length)
    : header;
  return raw === cfg.serviceRoleKey;
}
