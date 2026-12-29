#!/usr/bin/env bash
# scripts/build-pinned.sh — pinned-env build + dist poison-grep (D-152).
#
# Closes the run-94 env-poison class WITHOUT deploying: runs the exact build
# used by deploy-pages-preview.sh but stops after the gates. The repo .env
# carries DEV Supabase values (http://145.241.109.213:8001 + a publishable
# key) and vite merges process.env OVER .env files, so any unpinned local
# build poisons the bundle — run 94 shipped the dev IP into dist by sourcing
# repo .env (caught by the dist grep, rebuilt clean). This script makes the
# pinned-env + grep sequence ONE command so no future build can skip it.
#
# What it does:
#   1. Refuses a dirty tree (shared-checkout discipline).
#   2. Exports the prod client config read from the LIVE deployed bundle
#      (never from repo .env — same pin logic as deploy-pages-preview.sh).
#   3. Builds (npm run pages:build, PAGES_BUILD=1) + deletes sourcemaps.
#   4. Runs the strict bundle-config gate (one address, one key).
#   5. Greps dist/ for the dev IP 145.241.109.213, any service-role key
#      material, and a localhost database address — exits NON-ZERO on a hit.
#
# NEVER deploys anything. For deploys use scripts/deploy-pages-preview.sh.
#
# Usage:
#   scripts/build-pinned.sh
#   RED_PROOF=1 scripts/build-pinned.sh   # export dev poison AFTER the pins
#                                         # (run-94 class); expects FAIL

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

REPO_ROOT=$(git rev-parse --show-toplevel)

log() { printf '[build-pinned] %s\n' "$*"; }
die() { printf '[build-pinned] FAIL: %s\n' "$*" >&2; exit 1; }

# ── guard rails ─────────────────────────────────────────────────────────────
command -v npx >/dev/null || die "npx not found"
command -v curl >/dev/null || die "curl not found"
if ! git diff --quiet || ! git diff --cached --quiet; then
  die "refuses a dirty tree — commit or stash first (shared-checkout discipline)"
fi

# ── red-proof hook: the poison itself is exported AFTER the pin exports below
#    (vite merges process.env over everything — an exported dev value is the
#    exact run-94 class; sourcing repo .env alone would be silently overwritten
#    by the pins and never go red). Early RED_PROOF=1 just validates the flag.
if [ "${RED_PROOF:-}" = "1" ]; then
  log "RED_PROOF=1 requested — dev poison will be exported after the pin exports"
fi

# ── read the public client config from the live deployed bundle ─────────────
log "reading the live deployed bundle for the public client config"
TMPDIR_OT=$(mktemp -d)
trap 'rm -rf "$TMPDIR_OT"' EXIT
KEY_SOURCES=("https://staging.social-momentum-8zq.pages.dev/" "https://social-momentum-8zq.pages.dev/")
PIN_URL=""; PIN_KEY=""
for LIVE_BUNDLE in "${KEY_SOURCES[@]}"; do
  if curl -fsS --max-time 20 "$LIVE_BUNDLE" -o "$TMPDIR_OT/index.html" 2>/dev/null; then
    INDEX_JS=$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$TMPDIR_OT/index.html" | head -1)
    [ -n "$INDEX_JS" ] || continue
    curl -fsS --max-time 30 "${LIVE_BUNDLE}${INDEX_JS}" -o "$TMPDIR_OT/bundle.js" 2>/dev/null || continue
    PIN_URL=$(grep -oE 'https://[a-z0-9.-]+\.(supabase\.co|sslip\.io)' "$TMPDIR_OT/bundle.js" \
              | grep -v n8n | sort -u | head -1 || true)
    # The anon key is JWT-shaped (eyJ…): distinct JWTs; exactly one is correct.
    PIN_KEY=$(grep -oE 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+' "$TMPDIR_OT/bundle.js" \
              | sort -u | head -1 || true)
    [ -n "$PIN_URL" ] && [ -n "$PIN_KEY" ] && break
  fi
done

[ -n "$PIN_URL" ] || die "no Supabase address found in the live bundle"
[ -n "$PIN_KEY" ] || die "no public key found in the live bundle"
fp() {
  local v=$1
  if [ -z "$v" ]; then printf '<missing>'; return; fi
  if [ ${#v} -ge 16 ]; then printf '%s...%s' "${v:0:8}" "${v: -4}"; else printf '<%d chars>' "${#v}"; fi
}
log "pins: url=$PIN_URL key=$(fp "$PIN_KEY")"

# ── RED-PROOF POISON: export the DEV values AFTER the pin exports (vite merges
# process.env over everything, so an exported dev value wins — the exact run-94
# bug class). The pins above are then overwritten and the dist grep must catch
# the poisoned build and exit non-zero. ──────────────────────────────────────
if [ "${RED_PROOF:-}" = "1" ]; then
  export VITE_SUPABASE_URL="http://145.241.109.213:8001"
  export VITE_SUPABASE_ANON_KEY="sb_publishable_redproof_poison"
  log "RED_PROOF poison exported (dev IP :8001 + publishable test key) — the gates below must FAIL this build"
else
  # ── export the pins (highest precedence — beats any repo .env value) ──────
  export VITE_SUPABASE_URL="$PIN_URL"
  export VITE_SUPABASE_ANON_KEY="$PIN_KEY"
fi
# D-052 pin (public value). Not otherwise set here — a build that needs the
# OneSignal id without it is a deploy-path build (use deploy-pages-preview.sh).
export VITE_ONESIGNAL_APP_ID="fa9620b0-7c86-49c0-a7e5-1430e32a923d"
unset VITE_SUPABASE_SERVICE_ROLE_KEY SUPABASE_SERVICE_ROLE_KEY 2>/dev/null || true

# ── deps + build ────────────────────────────────────────────────────────────
if [ ! -d node_modules ]; then
  log "installing dependencies (lockfile-pinned)"
  npm ci --no-audit --no-fund
fi

log "building (PAGES_BUILD=1, hardened headers/routes generated into dist/)"
npm run pages:build

log "deleting sourcemaps from dist/"
find dist -name '*.map' -type f -delete

# ── gates ───────────────────────────────────────────────────────────────────
log "gate: bundle config (STRICT — one address, one key, matching database class)"
node scripts/check-bundle-config.mjs dist

# Dev-IP poison patterns. NOTE: the PINNED PROD host is itself
# sb.145.241.109.213.sslip.io (1 occurrence — verified identical to the live
# bundle), so a bare-IP pattern would false-positive every clean build. The
# poison always carries a scheme or port: http://145.241.109.213:8001 (repo
# .env), :3001 (emailTemplates fallback), :80/443-none. Match those forms only.
log "gate: dist poison grep (dev-IP scheme/port forms, service-role key material, localhost db)"
POISON_HITS=""
for PATTERN in '://145\.241\.109\.213' '145\.241\.109\.213:[0-9]' 'sb_secret_' 'VITE_SUPABASE_SERVICE_ROLE_KEY' 'localhost:[0-9]*/rest' 'http://127\.0\.0\.1'; do
  HITS=$(grep -rlE -- "$PATTERN" dist/assets/*.js dist/version.json 2>/dev/null || true)
  if [ -n "$HITS" ]; then
    log "gate: POISON HIT for pattern '$PATTERN':"
    printf '%s\n' "$HITS" | sed 's/^/    /'
    POISON_HITS="$POISON_HITS $PATTERN"
  fi
done
if [ -n "$POISON_HITS" ]; then
  die "poisoned dist — patterns found:$POISON_HITS (rebuild with this script; never source repo .env)"
fi
log "gate: dist poison grep clean"
log "OK — pinned-env build verified in dist/ (no deploy). Deploy = scripts/deploy-pages-preview.sh"
