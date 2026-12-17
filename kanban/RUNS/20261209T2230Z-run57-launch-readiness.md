# L11 — Launch-Readiness Report vs C1–C6 (run 57, 2026-12-09)

Factory deliverable per plan F12 (`~/projects/life-os/readiness/momentum-production-plan.md`
§3). Every claim below was re-verified LIVE on 2026-12-09 ~22:30–23:00 UTC with the commands
named in Evidence. This report informs the owner's soft-launch call; it DECIDES nothing.
Verdict format follows the plan's green/yellow/red.

## Verdict (one line)

**NOT soft-launch-ready yet — the factory side is essentially done; every remaining blocker is
one owner sitting:** the promote (RC fresh on 901e490), then 004 v3 + 005 applies, Oracle read
link, lawyer URLs, Qodo key, GATE.md review.

## Condition table

### C1 — Decided hosting: GREEN (one owner formality left)
- Production = Cloudflare Pages `social-momentum-8zq.pages.dev` since 2026-11-22 (PR #30,
  a639872, deployment 8dc06f40; full smoke PASS today).
- APP_URL + VITE_APP_URL moved to the production address 2026-11-29 (D-089); sign-in links and
  sign-in emails point at production.
- Netlify still serves as untouched fallback (smoke PASS today on both Netlify URLs).
  Remaining: owner yes to retire it (D-20261123-03).
- Evidence: momentum-smoke.py 45/45 PASS incl. all 4 sites (this run).

### C2 — Core loop EN+AR: GREEN on staging; production pending the promote
- The acceptance suite ran the core loop green on staging 2026-12-09 17:40Z + 18:03Z (spaced
  pair, run 56): Chromium 8/8 + WebKit 8/8 each run, EN + AR dir=rtl step green, zero-leftover
  cleanup, signed-in AI proof PASS (workers-ai, 174 tokens), deploy freshness enforced
  (901e490 == staging HEAD). kanban/ACCEPTANCE.json + kanban/RELEASE-CANDIDATE.md.
- Production still serves the 2026-11-22 bundle (a639b72-era), which CANNOT create a
  due-today task and lacks export-user-data + premium-interest functions — the promote
  (D-20261203-07, SAFE TO ANSWER for 901e490) carries the fixes. L10's production half
  verifies right after.
- Evidence: ACCEPTANCE.json engines/cleanup/aiProof fields read this run.

### C3 — Data protected: RED (owner-gated, everything else green)
- Scoped RLS 004 v3: BUILT, hardened, rehearsed (44/44 scratch-DB, run 45; self-leave policy
  stack verified safe, KC-12 ok run 56). NOT applied on prod — owner-only, and per D-057
  order it applies AFTER the promote.
- 005 premium_interest: not on prod (run 37 read-only check); the G3 "Get Premium" button
  answers a generic error on all deploys until applied. Owner-only, with/after the 004 window.
- Local backups: daily pg_dump healthy (14 days present in ~/backups/momentum, newest
  2026-12-09_030000; health.log "OK — all tiers up", 6510 OK entries).
- Off-site backup: upload + checksum PROVEN nightly — offsite.log ok=true through
  2026-12-09T03:20Z (gpg AES256, Oracle checksum matches, decrypt check passed).
- Remaining: (a) 004 v3 + 005 prod applies (owner sessions, after promote); (b) the
  download-from-bucket restore drill — needs a one-day READ link from the owner (open in
  OWNER-QUEUE since 2026-11-29).

### C4 — Safety net enforcing: GREEN (two owner-side remainders)
- pr-gate: ENFORCING on every push/PR — tsc 0 (since run 32/L6), vitest, build, bundle
  config gate, migrations fresh-apply. Latest run: PASS 22:31Z on staging (1m31s).
- security.yml: gitleaks BLOCKING; PASS 22:31Z. npm audit stays REPORT-ONLY per owner
  decision D-050 (flipping it = owner call; current: 2 critical + 17 high, all non-breaking
  or build-time; see STATE SEC 2026-12-08 line).
- semgrep: ENFORCING since run 48 (2026-12-05, `--error`, no continue-on-error; red-proof
  tests). NOTE: the standing DEBT line saying "advisory until 2026-12-11" is STALE — the
  48h-veto window already passed without a veto; corrected in this run's STATE update.
- release-verify: live and PASS on main (last: the 2026-11-22 promote merge, 21s). Its
  D-106(3) retarget now aims it at Pages production; the FIRST production-targeted run fires
  on the promote push — green-at-promote is the KC-13 check.
- uptime-probe: BUILT + drill-proven (issue #56 opened/bumped live by the probe, run 49);
  its 2-hourly schedule fires only from main — starts at the promote.
- Remaining: pr-agent needs an owner Qodo key (L7 remainder, open since 2026-11-27);
  release-verify production-fire confirmation = KC-13 at promote time.

### C5 — Monitored: GREEN on the VPS; probe starts at the promote
- Watchdog (every 150 min) + 10-min health + backup-verify (05:30) crons live; health.log
  all-OK, newest entries today.
- Heartbeat beats resumed post-run-52 regression: ~2.5h cadence, latest beat 20:50Z today
  (KC-10 half dispositioned ok in run 54).
- Injected-failure → alert path PROVEN live: the uptime probe opened issue #56 on a real FAIL
  and stayed deduped (run 49 drill).
- Remaining: the scheduled probe fires only from main (post-promote); PROBE_FULL_PROD=1
  should be set post-promote so production export/premium legs page too.

### C6 — Legal: RED (one outside wait, owner-started)
- Drafts are current and fact-verified: PR #60 (run 54) corrected legalContent.ts EN+AR to
  verified facts (Sentry switched off — bundle-verified 0 DSN in prod+staging this run via
  KC-11; export path + 2-week backup retention disclosed; n8n removed from processors;
  AI-training claim scoped) and landingCopy.ts claims matched the real flow. Sentry token
  scrubber shipped.
- Remaining: the owner sends /privacy + /terms to the lawyer (5 min, O4) — sign-off is the
  ~2-week outside wait, the longest pole. PDPL review rides the same lawyer pass.

## Score

GREEN: C1, C4, C5. YELLOW(on staging, promote-gated): C2. RED: C3 (owner applies + read
link), C6 (lawyer). Compare 2026-11-23: 1 green / 2 yellow / 2 red → now 3 green / 1
yellow / 2 red, and both reds are pure owner/lawyer actions with zero factory work left.

## The one owner sitting that closes the launch (unchanged roles, current items)

1. **Promote** D-20261203-07 — RC SAFE TO ANSWER for staging head 901e490 (PR staging→main;
   this profile merges/deploys on the owner's go, then KC-13 + probe checks fire).
2. **004 v3 + 005** prod applies (owner/Claude session, fresh dump → quiet window, order per
   D-057/D-101) → C3 RLS green.
3. **Oracle one-day READ link** → the download restore drill → C3 backup fully green.
4. **Lawyer URLs** (5 min) → starts the ~2-week C6 clock.
5. Optional-but-blocking-C4-completeness: **Qodo key** (pr-agent), **GATE.md review** (ASK-1),
   Netlify retirement yes.

## Evidence index (all commands this run, 2026-12-09 22:3x–23:0x UTC)

- `python3 ~/.hermes/profiles/momentum/scripts/momentum-smoke.py` → SMOKE: PASS 45/45.
- `kanban/ACCEPTANCE.json` (2026-12-09T18:03Z, deployed 901e490) + `kanban/RELEASE-CANDIDATE.md`.
- `~/backups/momentum/` (14 daily dumps, newest 12-09) + `health.log` all-OK.
- `~/backups/momentum-offsite/offsite.log` ok=true nightly through 2026-12-09T03:20Z.
- `gh run list`: pr-gate/security/semgrep PASS on staging 22:31Z; release-verify last run
  PASS on main (2026-11-22); uptime-probe.yml correctly 404 on main pre-promote.
- `gh issue view 56` OPEN (drill episode, closes on first green scheduled run post-promote).
- KC-11 disposition (run 56): live prod+staging bundles grepped — 0 Sentry DSN.
