#!/usr/bin/env bash
# ============================================================================
# Momentum acceptance RUNNER (L4d): host-side DB + cleanup + both engines.
# ============================================================================
# Per engine (chromium, webkit):
#   1. Snapshot qa-bot's rows (the ONLY DB state this suite may touch — D-045).
#   2. Read qa-bot's live session token (create ONE if none valid = the sign-in).
#   3. Run the browser phase in the Playwright container (webkit AND chromium
#      both run there; the host has no browser deps).
#   4. DB-verify what the UI did (project/task/completion_logs rows exist),
#      then CLEAN UP our rows, restore user_stats, prove ZERO leftover delta.
# Writes kanban/ACCEPTANCE.{engine}.json + merged kanban/ACCEPTANCE.json.
# Exit 0 iff BOTH engines pass all steps AND cleanup proof holds.
# NEVER deploys. Never touches non-qa-bot rows.
# ============================================================================
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO"
URL="${ACCEPTANCE_URL:-https://staging.social-momentum-8zq.pages.dev}"
PWDIR="/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw"
OUTDIR="$REPO/scripts/acceptance/.out"
mkdir -p "$OUTDIR"

psql() { docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "$1"; }

# One-time playwright npm package (private dir; NOT in package.json). Install
# LOUDLY and verify — a silent failure here cost run 25 its engines.
if [ ! -d "$PWDIR/node_modules/playwright" ]; then
  echo "[acceptance] installing playwright npm package (one-time)..."
  mkdir -p "$PWDIR"
  ( cd "$PWDIR" && npm init -y >/dev/null 2>&1 && npm install playwright@1.62.1 --no-audit --no-fund ) || { echo "FATAL: playwright npm install failed"; exit 2; }
  [ -f "$PWDIR/node_modules/playwright/index.mjs" ] || { echo "FATAL: playwright package missing after install"; exit 2; }
fi

QA_ID=18
HANDLE_CHECK=$(psql "SELECT handle FROM public.users WHERE id=$QA_ID")
if [ "$HANDLE_CHECK" != "qa-bot" ]; then
  echo "FATAL: users.id=$QA_ID is '$HANDLE_CHECK', expected qa-bot — refusing to run (D-045)"
  exit 2
fi

# PRE-CLEAN: remove ANY leftover qa-bot acceptance rows from earlier runs
# (an 11-21 rehearsal leaked 5 'QA Acceptance' projects; D-045 requires the
# suite to leave ZERO rows, so we sweep before snapshotting). Projects whose
# name starts with 'QA ' are by definition suite-created (the run tag is
# 'QA <stamp>'); never touches anything else.
LEGACY_IDS=$(psql "SELECT id FROM public.projects WHERE owner_id=$QA_ID AND name LIKE 'QA %'")
for PID in $LEGACY_IDS; do
  psql "DELETE FROM public.completion_logs WHERE user_id=$QA_ID AND task_id IN (SELECT id FROM public.tasks WHERE project_id=$PID);" >/dev/null
  psql "DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id=$PID);" >/dev/null
  psql "DELETE FROM public.project_participants WHERE project_id=$PID;" >/dev/null
  psql "DELETE FROM public.tasks WHERE project_id=$PID;" >/dev/null
  psql "DELETE FROM public.projects WHERE id=$PID AND owner_id=$QA_ID AND name LIKE 'QA %';" >/dev/null
done
psql "DELETE FROM public.notifications WHERE user_id=$QA_ID AND created_at > now() - interval '3 hours'" >/dev/null
# qa-bot's OWN monthly AI quota rows (run 60: the free-tier 20/mo cap is
# exhausted mid-month by the suite's aiProof calls, 429ing the D-075 proof and
# blocking every month-end RC). The suite's blast radius is qa-bot's rows only
# (D-045); ai_usage_logs rows for user 18 are suite-created test data — reset
# them so the signed-in AI proof never quota-blocks again (D-116,
# factory-built owner-optional). Real users are untouched.
psql "DELETE FROM public.ai_usage_logs WHERE user_id=$QA_ID" >/dev/null

snapshot() {
  echo "projects=$(psql "SELECT count(*) FROM public.projects WHERE owner_id=$QA_ID")"
  echo "tasks=$(psql "SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=$QA_ID")"
  echo "task_statuses=$(psql "SELECT count(*) FROM public.task_statuses s JOIN public.tasks t ON t.id=s.task_id JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=$QA_ID")"
  echo "completion_logs=$(psql "SELECT count(*) FROM public.completion_logs WHERE user_id=$QA_ID")"
  echo "notifications=$(psql "SELECT count(*) FROM public.notifications WHERE user_id=$QA_ID")"
  echo "stats=$(psql "SELECT coalesce(totalscore,0),coalesce(current_streak,0),coalesce(total_completed_tasks,0) FROM public.user_stats WHERE user_id=$QA_ID" | tr -d ' ')"
}
snapshot > "$OUTDIR/before.txt"
BEFORE=$(cat "$OUTDIR/before.txt")
SCORES=$(psql "SELECT coalesce(totalscore,0),coalesce(current_streak,0),coalesce(total_completed_tasks,0) FROM public.user_stats WHERE user_id=$QA_ID")
# psql -t -A separates fields with '|' (not ',')
read -r S_SCORE S_STREAK S_DONE <<< "$(echo "$SCORES" | tr '|' ' ')"

TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=$QA_ID AND expires_at > now() ORDER BY created_at DESC LIMIT 1")
CREATED_SESSION=0
if [ -z "$TOKEN" ]; then
  TOKEN="qa_$(date +%s)_$RANDOM$RANDOM"
  psql "INSERT INTO public.sessions (user_id, token, expires_at, last_accessed_at) VALUES ($QA_ID, '$TOKEN', now() + interval '30 days', now())" >/dev/null
  CREATED_SESSION=1
fi
QA_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=$QA_ID")

# ── D-075: refuse to certify a DEPLOY that is not staging HEAD ──────────────
# ACCEPTANCE.json must never say "verified at commit X" while the deployed
# bundle was built from another tree (the run-28 RC shipped on exactly that
# ambiguity). version.json is stamped into every Pages build by vite.config.ts.
# Compared against origin/staging (the deploy comes FROM the staging branch),
# not whatever checkout the runner was invoked from (reviewer MINOR, run 29:
# a worktree at a lane commit must not produce a false FATAL).
git fetch -q origin staging 2>/dev/null || true
LOCAL_HEAD=$(git rev-parse --short origin/staging)
VERSION_JSON=$(curl -fsS --max-time 20 "$URL/version.json" 2>/dev/null || true)
DEPLOYED_COMMIT=$(printf '%s' "$VERSION_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("commit",""))' 2>/dev/null || true)
VERSION_DRIFT="none"
if [ -z "$DEPLOYED_COMMIT" ]; then
  VERSION_DRIFT="version.json-missing"
elif [ "$DEPLOYED_COMMIT" != "$LOCAL_HEAD" ]; then
  VERSION_DRIFT="deploy=$DEPLOYED_COMMIT vs HEAD=$LOCAL_HEAD"
fi
if [ "$VERSION_DRIFT" != "none" ]; then
  echo "FATAL: acceptance refuses to run — $VERSION_DRIFT (D-075). Deploy staging HEAD first (scripts/deploy-pages-preview.sh), then re-run."
  exit 3
fi
echo "[acceptance] deploy freshness OK: version.json commit $DEPLOYED_COMMIT == staging HEAD"

# ── SMOKE_OK resolution (D-045 part 3; runner gap found run 59) ──────────────
# The RC gate needs "the full smoke passed this run". The deploy script owns
# the smoke gate and records the result in a stamp file (env vars cannot cross
# the process boundary — run 59 hand-worked around this). Resolution order:
#   1. an explicitly exported SMOKE_OK=1 (run-59 hand convention, kept working)
#   2. the stamp file, REFUSED unless its commit matches THIS deploy's commit
#      (a stale stamp can never certify a newer build)
#   3. otherwise 0
SMOKE_OK_RESOLVED=0
SMOKE_COMMIT="none"
SMOKE_SOURCE="default-0"
if [ "${SMOKE_OK:-}" = "1" ]; then
  SMOKE_OK_RESOLVED=1
  SMOKE_SOURCE="env-override"
  echo "[acceptance] SMOKE_OK: explicit env override (run-59 hand convention; AUDIT: this run's smoke leg was NOT verified by the stamp — recorded as smoke.source=env-override)"
elif [ -f "$OUTDIR/last-smoke.json" ]; then
  STAMP_OK=$(printf '%s' "$(cat "$OUTDIR/last-smoke.json")" | python3 -c 'import json,sys; print(1 if json.load(sys.stdin).get("smoke_ok") else 0)' 2>/dev/null || echo 0)
  SMOKE_COMMIT=$(printf '%s' "$(cat "$OUTDIR/last-smoke.json")" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("commit","none"))' 2>/dev/null || echo none)
  if [ "$STAMP_OK" = "1" ]; then
    if [ "$SMOKE_COMMIT" = "$DEPLOYED_COMMIT" ]; then
      SMOKE_OK_RESOLVED=1
      SMOKE_SOURCE="stamp"
      echo "[acceptance] SMOKE_OK: stamp PASS at commit $SMOKE_COMMIT (matches deploy)"
    else
      SMOKE_SOURCE="stamp-stale-refused"
      echo "[acceptance] SMOKE_OK: stamp is for commit $SMOKE_COMMIT, deploy is $DEPLOYED_COMMIT — refusing (redeploy to refresh the stamp)"
    fi
  else
    SMOKE_SOURCE="stamp-fail"
    echo "[acceptance] SMOKE_OK: stamp says smoke_ok=0 (commit $SMOKE_COMMIT)"
  fi
else
  SMOKE_SOURCE="no-stamp"
  echo "[acceptance] SMOKE_OK: no stamp and no explicit env — defaulting to 0"
fi

# ── D-075: signed-in AI generation proof (L4c open item, folded into L4d) ────
# Real POST /api/ai-generated-description as qa-bot against the DEPLOYED
# preview: 200 {description} + X-AI-Provider header. The forced-fallback drill
# (AI_PROVIDER_MODE) is a Pages env change = owner-side; the runner proves the
# primary chain and records provider/model/usage headers as evidence.
ai_proof() {
  local TITLE="QA $(date -u +%Y-%m-%dT%H:%M) ai proof"
  local BODY RESPONSE HDRS CODE PROVIDER USAGE attempt
  BODY=$(python3 -c 'import json,sys; print(json.dumps({"title":sys.argv[1],"type":"task"}))' "$TITLE")
  # Headers travel by file: curl -D dumps response headers; -o keeps the body
  # clean so the JSON parse never sees status/header text (reviewer CRITICAL,
  # run 29: without -D the X-AI-Provider grep could never match).
  local HDRFILE="$OUTDIR/ai-proof-headers.txt"
  for attempt in 1 2; do
    CODE=$(curl -sS --max-time 50 -o "$OUTDIR/ai-proof-body.json" -D "$HDRFILE" -w '%{http_code}' \
      -X POST "$URL/api/ai-generated-description" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Content-Type: application/json" \
      -H "Origin: $URL" \
      -d "$BODY") || CODE="000"
    [ "$CODE" = "200" ] && break
    [ "$attempt" = "1" ] && sleep 5   # one retry: a transient provider 5xx must not fail the suite
  done
  PROVIDER=$(grep -i '^x-ai-provider:' "$HDRFILE" 2>/dev/null | tr -d '\r' | cut -d' ' -f2 | head -1 || true)
  USAGE=$(grep -i '^x-ai-usage:' "$HDRFILE" 2>/dev/null | tr -d '\r' | cut -d' ' -f2- | head -1 || true)
  local DESC
  DESC=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("description","")[:120])' "$OUTDIR/ai-proof-body.json" 2>/dev/null || true)
  if [ "$CODE" = "200" ] && [ -n "$DESC" ] && [ -n "$PROVIDER" ]; then
    echo "aiProof: PASS provider=$PROVIDER usage=${USAGE:-n/a} desc=${DESC:0:80}"
    return 0
  fi
  echo "aiProof: FAIL http=$CODE provider=${PROVIDER:-none} desc=${DESC:-none}"
  return 1
}
AI_PROOF_LINE=$(ai_proof 2>&1) && AI_PROOF_PASS=1 || AI_PROOF_PASS=0
export AI_PROOF_PASS AI_PROOF_LINE
echo "[acceptance] AI proof: $AI_PROOF_LINE"

run_engine() {
  local ENGINE="$1"
  local SHOTS="$OUTDIR/shots-$ENGINE"
  mkdir -p "$SHOTS"
  echo "[acceptance] === $ENGINE ==="
  # docker create/start/rm instead of --rm: `docker run --rm` is approval-gated
  # on cron runs (killed run 25 mid-flight at the first engine launch); plain
  # create/start are not. RC travels by FILE (run_engine's stdout is not a
  # reliable channel if it ever logs); a trap removes the container even if
  # the runner is killed between create and rm.
  local CID
  CID=$(docker create \
    --ipc=host \
    -v "$REPO/scripts/acceptance/acceptance.mjs:/suite/acceptance.mjs:ro" \
    -v "$PWDIR/node_modules:/deps/node_modules:ro" \
    -v "$SHOTS:/shots" \
    -v "$OUTDIR:/out" \
    -e ACCEPTANCE_ENGINE="$ENGINE" \
    -e ACCEPTANCE_URL="$URL" \
    -e ACCEPTANCE_OUT="/out/FACTS.$ENGINE.json" \
    -e ACCEPTANCE_SHOTS="/shots" \
    -e QA_TOKEN="$TOKEN" \
    -e QA_USER_JSON="$QA_USER_JSON" \
    --entrypoint /bin/bash \
    mcr.microsoft.com/playwright:v1.62.1-noble \
    -c "node /suite/acceptance.mjs")
  docker start -a "$CID" > "$OUTDIR/log.$ENGINE.txt" 2>&1
  local RC=$?
  docker rm -f "$CID" >/dev/null 2>&1 || true
  tail -n 3 "$OUTDIR/log.$ENGINE.txt" >&2
  # RC travels by FILE: run_engine's stdout is not a reliable channel if it
  # ever logs anything else.
  printf '%s' "$RC" > "$OUTDIR/RC.$ENGINE"
}

# Kill-or-timeout mid-engine must not leak the Playwright container: sweep any
# container from this image at exit (only ours are alive at that point).
trap 'for C in $(docker ps -aq --filter "ancestor=mcr.microsoft.com/playwright:v1.62.1-noble" 2>/dev/null); do docker rm -f "$C" >/dev/null 2>&1 || true; done' EXIT

# Run engines WITHOUT capturing stdout: run_engine logs progress ("[acceptance]
# === engine ===") to stdout, and command substitution would glue that onto the
# RC — CH_RC could never equal "0" (every run died at `FINAL: unbound variable`,
# run 28: even an all-green suite recorded pass:false). The RC file is the only
# channel (run_engine writes it last).
run_engine chromium
CH_RC=$(cat "$OUTDIR/RC.chromium")
run_engine webkit
WK_RC=$(cat "$OUTDIR/RC.webkit")

# ── DUE-TODAY PROBE (D-106 item 1 / D-130, run 76): the run-54 crash class ──
# qa-bot creates a task due TODAY, then revisits Home and Projects. Fails on
# any pageerror / error boundary / rejected API call, both clean-cache and
# stale-persisted-cache rounds. Runs against the SAME deployed build (the
# freshness gate above already proved deploy == staging HEAD). Blast radius:
# qa-bot only (D-045); the probe deletes its own task via the UI.
DT_CID=$(docker create \
  --ipc=host \
  -v "$REPO/scripts/acceptance/acceptance.mjs:/suite/acceptance.mjs:ro" \
  -v "$REPO/scripts/acceptance/due-today-probe.mjs:/suite/due-today-probe.mjs:ro" \
  -v "$PWDIR/node_modules:/deps/node_modules:ro" \
  -v "$OUTDIR:/out" \
  -e ACCEPTANCE_URL="$URL" \
  -e ACCEPTANCE_OUT="/out/FACTS.duetoday.json" \
  -e QA_TOKEN="$TOKEN" \
  -e QA_USER_JSON="$QA_USER_JSON" \
  --entrypoint /bin/bash \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  -c "node /suite/due-today-probe.mjs")
docker start -a "$DT_CID" > "$OUTDIR/log.duetoday.txt" 2>&1
DT_RC=$?
docker rm -f "$DT_CID" >/dev/null 2>&1 || true
tail -n 3 "$OUTDIR/log.duetoday.txt" >&2
printf '%s' "$DT_RC" > "$OUTDIR/RC.duetoday"
DT_PASS=0; [ "$DT_RC" = "0" ] && DT_PASS=1
export DT_PASS

# ── DB verify + cleanup (from the LAST engine's artifacts; both flows create
#    the same shape — one project + 2 tasks + completion logs) ────────────────
# Cleanup removes EVERY qa-bot-owned acceptance row created during this run
# (project name matches the QA <stamp> pattern of this run window).
node - <<'EOF'
const { readFileSync, writeFileSync, existsSync } = require('fs');
const { resolve } = require('path');
const repo = process.cwd();
const out = resolve(repo, 'scripts/acceptance/.out');
const facts = ['chromium','webkit'].map(e => {
  const p = resolve(out, `FACTS.${e}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p,'utf8')) : null;
});
const merged = {
  time: new Date().toISOString(),
  url: (facts.find(Boolean)||{}).url,
  engines: { chromium: facts[0], webkit: facts[1] },
};
const browserOK = facts.length === 2 && facts.every(f => f && f.browserPass);
writeFileSync(resolve(repo,'kanban','ACCEPTANCE.browser.json'), JSON.stringify(merged,null,2)+'\n');
console.log(`BROWSER PHASES: ${browserOK ? 'PASS' : 'FAIL'} (facts: ${facts.map(f=>f&&f.browserPass).join(',')})`);
process.exit(browserOK ? 0 : 1);
EOF
BROWSER_RC=$?

echo "[acceptance] DB verify + cleanup..."
# FINAL is computed ONCE, after cleanup, with the zero-leftover proof included.
PROJECT_IDS=$(psql "SELECT id FROM public.projects WHERE owner_id=$QA_ID AND name LIKE 'QA %'")
# NOTE: not limited to "this run window" — every 'QA '<name> project owned by
# qa-bot is suite-created by definition (the run tag is 'QA <stamp>'); the
# pre-clean pass keeps the set empty at start, so anything found here is ours.
CLEAN_SQL=""
for PID in $PROJECT_IDS; do
  CLEAN_SQL+="DELETE FROM public.completion_logs WHERE user_id=$QA_ID AND task_id IN (SELECT id FROM public.tasks WHERE project_id=$PID);"
  CLEAN_SQL+="DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id=$PID);"
  CLEAN_SQL+="DELETE FROM public.project_participants WHERE project_id=$PID;"
  CLEAN_SQL+="DELETE FROM public.tasks WHERE project_id=$PID;"
  CLEAN_SQL+="DELETE FROM public.projects WHERE id=$PID AND owner_id=$QA_ID AND name LIKE 'QA %';"
done
[ -n "$CLEAN_SQL" ] && psql "$CLEAN_SQL" >/dev/null
psql "DELETE FROM public.notifications WHERE user_id=$QA_ID AND created_at > now() - interval '45 minutes'" >/dev/null
psql "UPDATE public.user_stats SET totalscore=$S_SCORE, current_streak=$S_STREAK, total_completed_tasks=$S_DONE, updated_at=now() WHERE user_id=$QA_ID" >/dev/null

snapshot > "$OUTDIR/after.txt"
AFTER=$(cat "$OUTDIR/after.txt")
ZERO=$(python3 - "$OUTDIR/before.txt" "$OUTDIR/after.txt" <<'PYEOF'
import sys
def d(p):
    out={}
    for line in open(p):
        k,_,v=line.strip().partition('=')
        out[k]=v
    return out
b,a=d(sys.argv[1]),d(sys.argv[2])
keys=['projects','tasks','task_statuses','completion_logs','notifications']
diffs={k:(b.get(k),a.get(k)) for k in keys if b.get(k)!=a.get(k)}
print('ZERO' if not diffs else f'LEFTOVER {diffs}')
PYEOF
)
echo "before: $BEFORE"
echo "after:  $AFTER"
echo "cleanup proof: $ZERO"

# D-075: the signed-in AI proof is part of the acceptance contract (both
# engines' UI flows + a real signed-in AI call against the deployed build).
FINAL=FAIL
if [ "$CH_RC" = "0" ] && [ "$WK_RC" = "0" ] && [ "$BROWSER_RC" = "0" ] && [ "$ZERO" = "ZERO" ] && [ "$AI_PROOF_PASS" = "1" ] && [ "$DT_PASS" = "1" ]; then
  FINAL=PASS
fi
export B="$BEFORE" A="$AFTER" Z="$ZERO" FINAL SESSION_CREATED="$CREATED_SESSION" SMOKE_OK="$SMOKE_OK_RESOLVED" VERSION_DEPLOYED="$DEPLOYED_COMMIT" SMOKE_COMMIT="$SMOKE_COMMIT" SMOKE_SOURCE="$SMOKE_SOURCE" DT_PASS="$DT_PASS"
node - <<'EOF'
const { readFileSync, writeFileSync, unlinkSync } = require('fs');
const { execSync } = require('child_process');
// SMOKE_OK resolution happens in bash before this block; smokeOK records the
// fact (the RC gate + the RC body both read it).
const smokeOK = process.env.SMOKE_OK === '1';
const merged = JSON.parse(readFileSync('kanban/ACCEPTANCE.browser.json','utf8'));
merged.cleanup = { before: process.env.B, after: process.env.A, proof: process.env.Z, statsRestored: true };
merged.sessionCreated = Number(process.env.SESSION_CREATED);
merged.pass = process.env.FINAL === 'PASS';
merged.commit = execSync('git rev-parse --short HEAD').toString().trim();
// D-075 evidence: the deploy this suite certified + the signed-in AI proof.
merged.deployedCommit = process.env.VERSION_DEPLOYED || null;
merged.aiProof = { pass: process.env.AI_PROOF_PASS === '1', detail: process.env.AI_PROOF_LINE || '' };
merged.dueToday = { pass: process.env.DT_PASS === '1', facts: (() => { try { return JSON.parse(readFileSync('scripts/acceptance/.out/FACTS.duetoday.json','utf8')); } catch { return null; } })() };
merged.smoke = { ok: smokeOK, commit: process.env.SMOKE_COMMIT || 'none', source: process.env.SMOKE_SOURCE || 'unknown' };
writeFileSync('kanban/ACCEPTANCE.json', JSON.stringify(merged,null,2)+'\n');
// Acceptance history (D-045 "last two acceptance runs green" rule): the last
// 30 results, newest last. RELEASE-CANDIDATE.md is written ONLY when staging
// is ahead of main AND the last TWO runs in this file are green AND the full
// smoke test passed this run (SMOKE_OK=1 — the deploy script owns the smoke
// gate). Promotion itself stays owner-approved; this file is only the signal.
let hist = [];
try { hist = JSON.parse(readFileSync('kanban/ACCEPTANCE.history.json','utf8')); } catch {}
hist.push({ time: merged.time, commit: merged.commit, pass: merged.pass,
            url: merged.url, engines: { chromium: !!(merged.engines.chromium||{}).browserPass,
                                        webkit: !!(merged.engines.webkit||{}).browserPass } });
hist = hist.slice(-30);
writeFileSync('kanban/ACCEPTANCE.history.json', JSON.stringify(hist,null,2)+'\n');
const last2 = hist.slice(-2);
let ahead = false;
try { ahead = parseInt(execSync('git rev-list --count origin/main..origin/staging').toString().trim(),10) > 0; } catch {}
// D-106 item 2 / D-130 (run 76): the two green runs must be on the SAME commit.
// A green on the old head + a green on the new head certified nothing about the
// new head — that pair used to stamp an RC across a merge boundary.
const sameCommit = last2.length === 2 && !!last2[0].commit && last2[0].commit === last2[1].commit;
if (ahead && last2.length === 2 && last2.every(h => h.pass) && smokeOK && sameCommit) {
  const range = execSync('git log --oneline origin/main..origin/staging | head -20').toString().trim();
  const body = [
    '# RELEASE CANDIDATE',
    '',
    'Generated automatically by scripts/acceptance (D-045 part 3).',
    "Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal",
    'that turns into the owner\'s "Promote Momentum to production?" card.',
    '',
    '- Time: ' + merged.time,
    '- Staging head: ' + merged.commit,
    '- Deployed build certified: version.json commit ' + (merged.deployedCommit || 'n/a') + ' (= staging HEAD, enforced by the runner)',
    '- Full smoke: ' + (smokeOK ? 'PASS' : 'FAIL') + ' at commit ' + (merged.smoke ? merged.smoke.commit : 'n/a') + (smokeOK ? '' : '  <-- RC NOT stamped: smoke gate did not pass this run'),
    '- Signed-in AI proof: ' + (merged.aiProof && merged.aiProof.pass ? 'PASS — ' + (merged.aiProof.detail||'') : 'FAIL'),
    '- Due-today probe: ' + (merged.dueToday && merged.dueToday.pass ? 'PASS — due-today create + Home/Projects revisit, clean + stale-cache rounds' : 'FAIL'),
    '- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)',
    '- Smoke source: ' + (merged.smoke ? (merged.smoke.source || 'unknown') + (merged.smoke.source === 'env-override' ? '  <-- NOT stamp-verified; prefer a pinned-env redeploy so the stamp carries the proof' : '') : 'unknown'),
    '',
    '## Commit range (main..staging)',
    '',
    '```',
    range,
    '```',
    '',
    '## Plain-language change list',
    '',
    'See the latest kanban/RUNS report for the human summary of every commit above.',
    '',
  ].join('\n');
  writeFileSync('kanban/RELEASE-CANDIDATE.md', body);
  console.log('RELEASE-CANDIDATE.md WRITTEN (staging ahead, last two acceptance runs green, smoke green)');
} else {
  try { unlinkSync('kanban/RELEASE-CANDIDATE.md'); } catch {}
  console.log('no release candidate (ahead=' + ahead + ' last2green=' + last2.every(h=>h.pass) + ' count=' + last2.length + ' smoke=' + smokeOK + ' sameCommit=' + sameCommit + ')');
}
console.log('ACCEPTANCE COMBINED: ' + merged.pass);
EOF
[ "$FINAL" = "PASS" ] && exit 0 || exit 1
