# Owner-delegated session — 2026-12-18 04:55–05:30Z (Claude, not a factory run)
**Mode:** owner-delegated Claude session (authorization row D-122). Factory run numbering is unchanged (last = 72).
**Model:** Claude Opus 5.5 (builder) · reviewer Claude Sonnet (separate subagent, different model)

## Promote health
Promote LANDED 2026-12-17 (owner PR #71, main 6b3ab5f). Re-verified live this session: Pages prod
`version.json` = 6b3ab5f (built 06:57Z); Netlify prod = the same commit. staging head after this
session: 649ceb0 + kanban commits.

## Preflight
- The shared checkout held an UNCOMMITTED D-121 row (Life OS worker, 03:53Z), exactly the kind of edit the
  heartbeat wipes. It was backed up first (staged-bak/), then committed with D-122/D-123 (973d9dc).
- The claude-hermes guard (PreToolUse hook) asks a human before writes to `.hermes`, `momentum-supabase`
  and `backups/`. This session was non-interactive, so those asks were refusals. Claude did not work around
  the guard. Live-file changes on those paths are STAGED with exact install commands
  (~/claude-sessions-20261218/staged-install/INSTALL.md).

## Cards answered (owner-delegated recommended defaults, D-122)
| Card | Outcome | Proof |
|---|---|---|
| D-20261210-05 heartbeat wipe | Repo FIXED: PR #74 (squash 649ceb0). Lost requests re-sent as committed rows. Live copy STAGED. | 5 sandbox tests; old script 4/5 red; review MERGE; CI green; prestate selection lists D-121..D-123 |
| D-20261204-08 server fixes | Backup flags: problem and fix PROVEN by scratch restore; patch STAGED. Release URLs: already DONE (#58). Skill texts STAGED. | rehearsal log §A: flagged dump −279 grant/ACL lines, unflagged identical; tonight's nightly 0 GRANT lines |
| D-20261203-08 / KC-17 functions | ALREADY DONE 2026-12-16; re-verified, not redeployed | fn-probes-0502.txt; magic link 7 used 12-17 06:28Z |
| 004 v3 + 005 | REHEARSED on a prod-data copy, 33/0; runbook STAGED; NOT applied | rehearsal-prodcopy-20261218.txt, RUNBOOK-004-005-prod-apply.md |
| D-20261123-03 Netlify | Stays DEFERRED; serves the correct commit | version.json both hosts = 6b3ab5f |

## Findings (evidence-cited)
1. **IMPORTANT (fixed in repo):** scripts/heartbeat.sh:44 (old) ran a hard reset to HEAD~1 after `pull --rebase` refused a dirty tree,
   destroying uncommitted DECISIONS.md rows. 13 Momentum factory requests (ledger 12-06..12-17) never reached the file.
2. **IMPORTANT (staged):** the nightly backup (`momentum-scheduler`, ops/backup-daily.sh:15) dumps with
   `--no-owner --no-privileges`. A restore loses 279 grant/ACL lines, so a restored DB would have the wrong permissions.
3. **MINOR:** scripts/rehearse-004xy.sh asserts "Y2a member adds a task" (rev 1); 004y rev 2 refuses it. The script is stale (D-127).
4. **MINOR:** @qa-bot's handle has a hyphen, so it can never use username sign-in (HANDLE_RE in supabase/functions/_shared/handle-login.ts:25).
   This affects the test bot only (1 of 17 users).
5. **NOTE:** the 004 rollback is functionally complete but not byte-exact: 4 helper functions remain and anon REFERENCES/TRIGGER are not re-granted
   (diff-pre-vs-rollback.txt). Both are harmless; recorded in the runbook.

## Built this session
**PR #74, fix(monitoring): heartbeat never wipes uncommitted work** (tier B; squash 649ceb0)
- Beat commit limited to the heartbeat path; fetch first and SKIP the beat when upstream changed a path with uncommitted edits;
  `rebase --autostash`; soft reset only while HEAD is our own beat; skip while a rebase/merge is in progress; loud warning on stdout+stderr.
- tests/heartbeat-nowipe.test.ts: static pins + 4 real-git sandbox scenarios. Red-proof: old script 4/5 FAIL, new 5/5 PASS.
- Review (Sonnet subagent, read-only): round 1 MERGE-WITH-FIXES (2 IMPORTANT: autostash-reapply conflict left markers; no test for it).
  Both fixed (overlap skip + new test). Round 2 MERGE; minor `--no-renames` applied.
- CI: gate PASS, gitleaks PASS, semgrep (enforcing) PASS, npm audit PASS, GitGuardian PASS.
- Rollback: `git revert 649ceb0` on staging (no runtime surface).

## Tier C merged
None.

## Rehearsal (no production change)
`rehearse-prodcopy-20261218.sh` (in the evidence folder). Production DB `postgres` was only READ (pg_dump). Scratch DBs
`claude_reh_full_20261218` / `claude_reh_flags_20261218` were created inside momentum-db and DROPPED. The raw dumps (PII) were deleted
and their sha256 kept in the log. No network triggers exist on public tables (only task_count_trigger), so nothing on the copy could notify a user.
Run 1 reported 3 FAILs, all from function-ACL element ORDER in my comparison (same entries, different order). Run 2 sorted the
ACL items and got 33 PASS / 0 FAIL. Both logs are kept.

## Deferred / not done (and why)
- Live installs (heartbeat, backup scripts + scheduler rebuild, two factory skills): guard-protected paths in a non-interactive session.
- Backups were written to ~/claude-sessions-20261218/staged-bak/ instead of ~/backups/claude-hermes/momentum-20261218/ (guard).
- Life OS ledger cards were not updated by this session (the chief-of-staff desk reads OWNER-QUEUE/DECISIONS).

## Next-run recommendation (factory)
1. D-123 order: the D-121 scripts-only PR, then the LAWYER-GAPS links, then the run-53 report, then the plan refresh.
2. Small fix: flip Y2a in scripts/rehearse-004xy.sh to expect refusal (rev 2).
3. KC-17: disposition ok using D-126 evidence.
