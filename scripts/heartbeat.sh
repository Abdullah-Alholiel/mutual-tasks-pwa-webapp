#!/usr/bin/env bash
# VPS watchdog heartbeat — run by the momentum-scheduler container's health
# timer (appended to its existing 10-min health script) or by cron on the VPS.
# Writes/updates docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md and git-pushes it to
# staging. The EXTERNAL uptime probe (GitHub Actions, scripts/uptime-probe.py)
# reads this file's age: stale beyond 12h = the VPS monitoring plane died even
# if the static Pages sites still answer.
#
# Rate-limit note: this pushes only when the minute-stamp changes (once every
# 10 min at the scheduler's cadence), i.e. ~144 tiny commits/day on a
# docs-only path with zero CI cost (workflows ignore docs/ paths).
set -euo pipefail
REPO="${MOMENTUM_REPO:-/home/ubuntu/projects/mutual-tasks-pwa-webapp}"
HB="$REPO/docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md"
STAMP="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

cd "$REPO"
# HARD GUARD: stamping/pushing may only happen when the checked-out branch IS
# staging. A shared checkout left on a lane branch must NEVER push anywhere
# (that would bypass PR gates and could move staging to unreviewed lane HEAD).
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "staging" ] || { echo "heartbeat: not on staging ($BRANCH), skip"; exit 0; }

mkdir -p "$(dirname "$HB")"
cat > "$HB" <<EOF
# VPS watchdog heartbeat

last beat: ${STAMP}
source: momentum-scheduler health timer (heartbeat.sh), lane L9
checked by: external uptime probe (GitHub Actions) + factory watchdog
EOF

git add "$HB"
if git diff --cached --quiet; then
  exit 0  # same minute — nothing to push
fi
# Commit OUR beat first (rebase requires a clean tree), then rebase-only push;
# never force. A sibling landing a commit first = retry next beat.
git commit -m "chore(monitoring): heartbeat beat ${STAMP}" --quiet || {
  echo "heartbeat: commit failed, skipping this beat"; exit 0; }
if ! git pull --rebase --quiet origin staging; then
  echo "heartbeat: rebase failed, dropping this beat (retry next cycle)"
  git rebase --abort 2>/dev/null || true
  git reset --hard HEAD~1  # drop only OUR just-made beat commit
  exit 0
fi
if git push origin staging --quiet; then
  echo "heartbeat: ${STAMP} pushed"
else
  echo "heartbeat: push failed, skipping this beat"
fi
