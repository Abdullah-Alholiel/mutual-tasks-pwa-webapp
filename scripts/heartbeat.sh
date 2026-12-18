#!/usr/bin/env bash
# VPS watchdog heartbeat — run by the momentum factory watchdog cron
# (~/.hermes/profiles/momentum/scripts/factory-watchdog.sh, step 0).
# Writes/updates docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md and git-pushes it to
# staging. The EXTERNAL uptime probe (GitHub Actions, scripts/uptime-probe.py)
# reads this file's age: stale beyond 12h = the VPS monitoring plane died even
# if the static Pages sites still answer.
#
# Rate-limit note: this pushes only when the minute-stamp changes, i.e. tiny
# commits on a docs-only path with zero CI cost (workflows ignore docs/ paths).
#
# NEVER-WIPE RULE (D-20261210-05, 2026-12-18): this runs in the SHARED checkout
# where the factory and the Life OS worker leave uncommitted kanban edits
# (DECISIONS.md rows = factory requests). The old version did a hard reset to
# HEAD~1 when `pull --rebase` refused a dirty tree, which silently destroyed
# those edits (requests sent 12-06..12-17 never arrived). Rules now:
#   - commit ONLY the heartbeat path (other staged/unstaged work is untouched);
#   - rebase with --autostash so a dirty tree no longer blocks the pull, but
#     SKIP the beat when upstream changed a path that is dirty here (stops
#     conflict markers from landing in the shared checkout);
#   - the heartbeat file itself is script-owned and always overwritten;
#   - on failure, drop our beat commit with a SOFT reset (index + working tree
#     kept) and only if HEAD is still exactly our beat commit;
#   - never use a hard reset, checkout --, clean, or stash drop here.
# tests/heartbeat-nowipe.test.ts pins these rules and proves a dirty tree survives.
set -euo pipefail
REPO="${MOMENTUM_REPO:-/home/ubuntu/projects/mutual-tasks-pwa-webapp}"
REMOTE="${HEARTBEAT_REMOTE:-origin}"
HB_REL="docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md"
HB="$REPO/$HB_REL"
STAMP="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

cd "$REPO"
# HARD GUARD: stamping/pushing may only happen when the checked-out branch IS
# staging. A shared checkout left on a lane branch must NEVER push anywhere
# (that would bypass PR gates and could move staging to unreviewed lane HEAD).
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "staging" ] || { echo "heartbeat: not on staging ($BRANCH), skip"; exit 0; }

# Someone else's rebase/merge/cherry-pick in progress: do not touch anything.
GITDIR="$(git rev-parse --git-dir)"
for f in rebase-merge rebase-apply MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD; do
  [ -e "$GITDIR/$f" ] && { echo "heartbeat: $f in progress, skip"; exit 0; }
done

mkdir -p "$(dirname "$HB")"
cat > "$HB" <<EOF
# VPS watchdog heartbeat

last beat: ${STAMP}
source: momentum factory watchdog (heartbeat.sh), lane L9
checked by: external uptime probe (GitHub Actions) + factory watchdog
EOF

if git diff --quiet -- "$HB_REL" && git diff --cached --quiet -- "$HB_REL"; then
  exit 0  # same minute — nothing to push
fi
# Commit ONLY our file (pathspec commit): anything else staged stays staged.
git commit --quiet -m "chore(monitoring): heartbeat beat ${STAMP}" -- "$HB_REL" || {
  echo "heartbeat: commit failed, skipping this beat"; exit 0; }
BEAT_SHA="$(git rev-parse HEAD)"

drop_beat() {
  # Soft reset: moves HEAD back one commit, keeps index AND working tree, so no
  # uncommitted edit anywhere in the checkout can be lost. Only when HEAD is
  # still exactly our beat commit.
  if [ "$(git rev-parse HEAD)" = "$BEAT_SHA" ]; then
    git reset --soft --quiet HEAD~1
    git restore --staged -- "$HB_REL" 2>/dev/null || true
  fi
}

warn() { echo "heartbeat: $*"; echo "heartbeat: $*" >&2; }

if ! git fetch --quiet "$REMOTE" staging; then
  warn "fetch failed, dropping this beat (retry next cycle)"; drop_beat; exit 0
fi
# CONFLICT PREVENTION: if upstream changed a path that has uncommitted (staged
# or unstaged) edits here, re-applying the autostash would leave conflict
# markers in the shared checkout. Do not rebase at all: skip this beat and say
# which files need committing. (A stale beat >12h pages via the uptime probe.)
DIRTY="$( { git diff --no-renames --name-only HEAD~1; git diff --no-renames --name-only --cached HEAD~1; } | grep -vxF "$HB_REL" | sort -u || true)"
if [ -n "$DIRTY" ]; then
  INCOMING="$(git diff --no-renames --name-only HEAD "$REMOTE/staging" | sort -u)"
  OVERLAP="$(comm -12 <(printf '%s\n' "$DIRTY") <(printf '%s\n' "$INCOMING"))"
  if [ -n "$OVERLAP" ]; then
    warn "WARNING skipped beat: uncommitted edits in the shared checkout overlap upstream changes — commit them: $(echo $OVERLAP)"
    drop_beat
    exit 0
  fi
fi

if ! git rebase --autostash --quiet "$REMOTE/staging"; then
  warn "rebase failed, dropping this beat (retry next cycle)"
  git rebase --abort 2>/dev/null || true   # abort also re-applies the autostash
  drop_beat
  exit 0
fi
# Belt and braces: never leave unmerged entries without a loud alert.
if [ -n "$(git ls-files -u)" ]; then
  warn "WARNING autostash re-apply conflicted; the edits are SAFE in 'git stash list' (top entry). Fix by hand before committing anything in the shared checkout."
fi
if git push "$REMOTE" staging --quiet; then
  echo "heartbeat: ${STAMP} pushed"
else
  echo "heartbeat: push failed, skipping this beat"
fi
