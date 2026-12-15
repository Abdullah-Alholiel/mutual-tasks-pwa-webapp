// ============================================================================
// D-105 / D-20261203-09 (email lock-down) unit tests — run 67
// ============================================================================
// Covers the two D-105 steps built this run:
//   step 1: send-email caller authorization (service-key-only, fail-closed)
//   step 3: per-address magic-link cooldown (sliding window, neutral on login)
//
// Both helpers are Deno-free by design and execute directly under vitest.
import { describe, it, expect } from 'vitest';
import {
  isAuthorizedEmailCaller,
  EMAIL_CALLER_FORBIDDEN,
} from '../../supabase/functions/_shared/email-caller-auth';
import {
  checkLinkCooldown,
  LINK_COOLDOWN_MAX_ACTIVE,
  LINK_COOLDOWN_PENALTY_MS,
} from '../../supabase/functions/_shared/link-cooldown';

const SERVICE_KEY = 'sb_service_role_test_key_000000000000';

// ---------------------------------------------------------------------------
// Step 1: caller authorization — fail CLOSED
// ---------------------------------------------------------------------------
describe('D-105 step 1: send-email caller authorization', () => {
  const cfg = (authHeader: string | null, key = SERVICE_KEY) => ({
    serviceRoleKey: key,
    authorizationHeader: authHeader,
  });

  it('accepts the service role key as a bare Authorization value (functions.invoke shape)', () => {
    expect(isAuthorizedEmailCaller(cfg(SERVICE_KEY))).toBe(true);
  });

  it('accepts the service role key with the Bearer prefix', () => {
    expect(isAuthorizedEmailCaller(cfg(`Bearer ${SERVICE_KEY}`))).toBe(true);
  });

  it('is case-insensitive on the Bearer prefix only, never on the key', () => {
    expect(isAuthorizedEmailCaller(cfg(`bearer ${SERVICE_KEY}`))).toBe(true);
    expect(isAuthorizedEmailCaller(cfg(SERVICE_KEY.toUpperCase()))).toBe(false);
  });

  it('rejects the anon key', () => {
    expect(isAuthorizedEmailCaller(cfg('sb_anon_key_different'))).toBe(false);
  });

  it('rejects a missing header (fail closed)', () => {
    expect(isAuthorizedEmailCaller(cfg(null))).toBe(false);
  });

  it('rejects when the server-side key is not configured (fail closed)', () => {
    expect(isAuthorizedEmailCaller(cfg(SERVICE_KEY, ''))).toBe(false);
  });

  it('never accepts a prefix or suffix of the key', () => {
    expect(isAuthorizedEmailCaller(cfg(SERVICE_KEY.slice(0, -2)))).toBe(false);
    expect(isAuthorizedEmailCaller(cfg(`${SERVICE_KEY}x`))).toBe(false);
  });

  it('exposes a generic, internal-free refusal message', () => {
    expect(EMAIL_CALLER_FORBIDDEN).not.toMatch(/service_role|key|supabase/i);
  });
});

// ---------------------------------------------------------------------------
// Step 3: link cooldown
// ---------------------------------------------------------------------------
describe('D-105 step 3: magic-link cooldown', () => {
  const now = new Date('2026-12-15T18:00:00Z');
  const inMs = (ms: number, from = now) => new Date(from.getTime() + ms).toISOString();
  const EXPIRY_MS = 15 * 60 * 1000; // matches MAGIC_LINK_EXPIRY_MS
  const liveRow = (offsetMs = 0): { expires_at: string } => ({
    expires_at: inMs(EXPIRY_MS - offsetMs),
  });

  it('allows when there are no live links', () => {
    expect(checkLinkCooldown([], now)).toEqual({ allowed: true });
  });

  it(`allows up to ${LINK_COOLDOWN_MAX_ACTIVE} live links`, () => {
    const rows = Array.from({ length: LINK_COOLDOWN_MAX_ACTIVE }, () => liveRow());
    expect(checkLinkCooldown(rows, now).allowed).toBe(true);
  });

  it('refuses at more than MAX live links with a Retry-After', () => {
    const rows = Array.from({ length: LINK_COOLDOWN_MAX_ACTIVE + 1 }, () => liveRow());
    const d = checkLinkCooldown(rows, now);
    expect(d.allowed).toBe(false);
    // Refusal holds at least the penalty window.
    expect(d.retryAfterSeconds!).toBeGreaterThanOrEqual(LINK_COOLDOWN_PENALTY_MS / 1000);
  });

  it('expired rows never count (no permanent block from old links)', () => {
    const rows = [
      { expires_at: inMs(-1000) }, // expired a second ago
      { expires_at: inMs(-60 * 1000) },
      { expires_at: inMs(-EXPIRY_MS) },
    ];
    expect(checkLinkCooldown(rows, now)).toEqual({ allowed: true });
  });

  it('refusal never comes sooner than the penalty floor, even if a slot frees early', () => {
    // 4 live links, the oldest expiring in 60s — but the 10-minute penalty
    // floor must win so a retry storm cannot poll for the exact expiry.
    const rows = [
      { expires_at: inMs(60 * 1000) },
      liveRow(),
      liveRow(),
      liveRow(),
    ];
    const d = checkLinkCooldown(rows, now);
    expect(d.allowed).toBe(false);
    expect(d.retryAfterSeconds!).toBeGreaterThanOrEqual(LINK_COOLDOWN_PENALTY_MS / 1000);
  });

  it('tolerates malformed expires_at rows without crashing', () => {
    const rows = [{ expires_at: 'not-a-date' }, { expires_at: '' }, liveRow()];
    expect(checkLinkCooldown(rows, now).allowed).toBe(true);
  });
});
