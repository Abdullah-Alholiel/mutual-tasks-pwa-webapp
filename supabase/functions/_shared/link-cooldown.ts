// ============================================================================
// Per-address sign-in-link cooldown (D-105 / D-20261203-09, step 3)
// ============================================================================
// Sliding-window rate limit on magic-link requests, computed server-side.
// Any caller that reaches a magic_links INSERT (the email path and the D-102
// handle path) passes through checkLinkCooldown() first. The window is keyed
// on the recipient address (already normalized/resolved by the caller), and
// counts PREVIOUS links that are still inside their validity window — so a
// flood of requests cannot exceed `maxActiveLinks` live links per address.
//
// Deno-free by design (same pattern as email-delivery.ts): the decision logic
// is a pure function over a row list so vitest executes it directly under
// Node; the edge function supplies the rows from its service client.
//
// NOTE on concurrency (reviewer IMPORTANT, run 67): the read-then-insert is
// NOT atomic — a parallel burst can slip past the read. The insert path
// mitigates the worst case by retrying the read in the same helper
// (see linkCoolingDown), but a hard per-address guarantee belongs in the DB
// (trigger/constraint); recorded as follow-up, not built here (schema change
// on magic_links = migration territory).
// ============================================================================

/** How many links may exist per address inside the validity window. */
export const LINK_COOLDOWN_MAX_ACTIVE = 3;

/** How long to refuse further requests once the cap is hit (ms). */
export const LINK_COOLDOWN_PENALTY_MS = 10 * 60 * 1000;

export interface MagicLinkCooldownRow {
  expires_at: string;
  created_at?: string;
}

export interface CooldownDecision {
  allowed: boolean;
  /** Seconds until the client may retry; present only when refused. */
  retryAfterSeconds?: number;
}

/**
 * Decide whether a new magic link may be issued for this address.
 *
 * Rules:
 * - Rows whose validity window has already ended never count.
 * - Otherwise, at most LINK_COOLDOWN_MAX_ACTIVE live links per address.
 * - When the cap is hit, refusals last until enough links expire — at least
 *   LINK_COOLDOWN_PENALTY_MS from now (never shorter under retry storms).
 */
export function checkLinkCooldown(
  rows: MagicLinkCooldownRow[],
  now: Date = new Date(),
): CooldownDecision {
  const nowMs = now.getTime();
  const live = rows.filter((r) => {
    const exp = Date.parse(r.expires_at);
    return Number.isFinite(exp) && exp > nowMs;
  });

  if (live.length <= LINK_COOLDOWN_MAX_ACTIVE) {
    return { allowed: true };
  }

  // Refuse until either enough links age out or the minimum penalty passes.
  const expiryTimes = live
    .map((r) => Date.parse(r.expires_at))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  // Once 3 are live, the soonest a slot frees is the OLDEST live link's
  // expiry; but keep the floor at the penalty window from now.
  const oldestLive = expiryTimes[0] ?? nowMs + LINK_COOLDOWN_PENALTY_MS;
  const penaltyFloor = nowMs + LINK_COOLDOWN_PENALTY_MS;
  const retryAt = Math.max(oldestLive, penaltyFloor);
  const retryAfterSeconds = Math.max(1, Math.ceil((retryAt - nowMs) / 1000));
  return { allowed: false, retryAfterSeconds };
}
