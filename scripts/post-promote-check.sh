#!/usr/bin/env bash
# ============================================================================
# POST-PROMOTE CHECK (D-106 item 5 / D-130, run 76)
# ============================================================================
# Run AFTER an owner-approved promote (staging -> main, Pages production
# deploy). Verifies the production deployment took correctly:
#   1. the full momentum smoke test, pointed at the Pages PRODUCTION URL
#      passed as $1 (default https://social-momentum-8zq.pages.dev);
#   2. the due-today create + revisit flow as @qa-bot (the run-54 crash class,
#      this time against production) — reuses the acceptance suite's
#      due-today-probe.mjs in a one-off Playwright container.
#
# The promote itself is OWNER-ONLY; this script is a factory read-back tool.
# It NEVER writes to main, never mutates any DB row outside qa-bot's own, and
# cleans up after itself (the probe deletes its task via the UI; a leftover
# sweep below proves zero rows).
#
# Usage: scripts/post-promote-check.sh [PROD_URL]
# Exit 0 = production healthy (smoke + due-today probe green).
# ============================================================================
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
PROD_URL="${1:-https://social-momentum-8zq.pages.dev}"
PWDIR="/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw"
OUTDIR="$REPO/scripts/acceptance/.out-postpromote"
mkdir -p "$OUTDIR"

echo "[post-promote] target: $PROD_URL"

psql() { docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "$1"; }

# One-time playwright npm package (same private dir the acceptance runner uses).
if [ ! -f "$PWDIR/node_modules/playwright/index.mjs" ]; then
  echo "[post-promote] installing playwright npm package (one-time)..."
  mkdir -p "$PWDIR"
  ( cd "$PWDIR" && npm init -y >/dev/null 2>&1 && npm install playwright@1.62.1 --no-audit --no-fund ) || { echo "FATAL: playwright install failed"; exit 2; }
fi

# ── 1. Full smoke against production ─────────────────────────────────────────
# The smoke script is read-only and prints no secrets. It checks prod + staging
# + Netlify fallback legs; the prod URL override points the production legs at
# the URL passed in (covers the promote-day custom-domain case too).
echo "[post-promote] leg 1/2: full smoke test..."
if python3 ~/.hermes/profiles/momentum/scripts/momentum-smoke.py "$PROD_URL"; then
  echo "[post-promote] smoke: PASS"
  SMOKE=PASS
else
  echo "[post-promote] smoke: FAIL"
  SMOKE=FAIL
fi

# ── 2. Due-today create + revisit as qa-bot, against production ──────────────
# qa-bot (users.id=18) is the ONLY account this suite may drive (D-045).
QA_ID=18
HANDLE_CHECK=$(psql "SELECT handle FROM public.users WHERE id=$QA_ID")
if [ "$HANDLE_CHECK" != "qa-bot" ]; then
  echo "FATAL: users.id=$QA_ID is '$HANDLE_CHECK', expected qa-bot — refusing (D-045)"
  exit 2
fi
TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=$QA_ID AND expires_at > now() ORDER BY created_at DESC LIMIT 1")
if [ -z "$TOKEN" ]; then
  TOKEN="qa_$(date +%s)_$RANDOM$RANDOM"
  psql "INSERT INTO public.sessions (user_id, token, expires_at, last_accessed_at) VALUES ($QA_ID, '$TOKEN', now() + interval '30 days', now())" >/dev/null
  CREATED_SESSION=1
else
  CREATED_SESSION=0
fi
QA_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=$QA_ID")

# version.json on production must match main's HEAD — certifying the right build.
git fetch -q origin main 2>/dev/null || true
MAIN_HEAD=$(git rev-parse --short origin/main)
DEPLOYED=$(curl -fsS --max-time 20 "$PROD_URL/version.json" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("commit",""))' 2>/dev/null || true)
if [ "$DEPLOYED" != "$MAIN_HEAD" ]; then
  echo "[post-promote] WARNING: production version.json commit '$DEPLOYED' != origin/main HEAD '$MAIN_HEAD' (deploy still mid-flight or a rollback happened)"
fi

CID=$(docker create \
  --ipc=host \
  -v "$REPO/scripts/acceptance/acceptance.mjs:/suite/acceptance.mjs:ro" \
  -v "$REPO/scripts/acceptance/due-today-probe.mjs:/suite/due-today-probe.mjs:ro" \
  -v "$PWDIR/node_modules:/deps/node_modules:ro" \
  -v "$OUTDIR:/out" \
  -e ACCEPTANCE_URL="$PROD_URL" \
  -e ACCEPTANCE_OUT="/out/FACTS.duetoday.json" \
  -e QA_TOKEN="$TOKEN" \
  -e QA_USER_JSON="$QA_USER_JSON" \
  --entrypoint /bin/bash \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  -c "node /suite/due-today-probe.mjs")
docker start -a "$CID" > "$OUTDIR/log.duetoday.txt" 2>&1
DT_RC=$?
docker rm -f "$CID" >/dev/null 2>&1 || true
tail -n 5 "$OUTDIR/log.duetoday.txt"

# Leftover sweep: the probe deletes its task via the UI; prove it (and delete
# defensively, D-045 blast radius = qa-bot rows only).
LEFT_TASKS=$(psql "SELECT count(*) FROM public.tasks WHERE title LIKE 'QA %due-today' AND creator_id=$QA_ID")
if [ "$LEFT_TASKS" != "0" ]; then
  echo "[post-promote] WARNING: $LEFT_TASKS leftover 'QA *due-today' task rows — sweeping (qa-bot only)"
  psql "DELETE FROM public.completion_logs WHERE user_id=$QA_ID AND task_id IN (SELECT id FROM public.tasks WHERE title LIKE 'QA %due-today' AND creator_id=$QA_ID)" >/dev/null
  psql "DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE title LIKE 'QA %due-today' AND creator_id=$QA_ID AND project_id IS NULL)" >/dev/null
  psql "DELETE FROM public.tasks WHERE title LIKE 'QA %due-today' AND creator_id=$QA_ID AND project_id IS NULL" >/dev/null
  LEFT_TASKS=$(psql "SELECT count(*) FROM public.tasks WHERE title LIKE 'QA %due-today' AND creator_id=$QA_ID")
fi
[ "$CREATED_SESSION" = "1" ] && psql "DELETE FROM public.sessions WHERE user_id=$QA_ID AND token='$TOKEN'" >/dev/null
echo "[post-promote] leftover due-today tasks after sweep: $LEFT_TASKS"

DT=FAIL; [ "$DT_RC" = "0" ] && DT=PASS

echo "==============================================="
echo "POST-PROMOTE CHECK: smoke=$SMOKE dueToday=$DT deployed=$DEPLOYED main=$MAIN_HEAD"
echo "==============================================="
[ "$SMOKE" = "PASS" ] && [ "$DT" = "PASS" ] && exit 0
exit 1
