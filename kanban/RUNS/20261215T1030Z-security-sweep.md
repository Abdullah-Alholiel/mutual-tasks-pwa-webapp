# Security sweep — 2026-12-15 10:30 UTC (Tue weekly, read-only)

Scope: weekly sweep per momentum-security-audit (momentum profile). NO fixes in this job.
Evidence: script output `~/.hermes/profiles/momentum/cron/output/security-sweep-2026-12-15_1030.txt`
+ re-verification commands below. Board: momentum-factory. STATE.json SEC line updated + committed.

## Triage of the 3 script findings

1. npm audit full tree: 37 vulns (1 critical + 17 high + 17 moderate + 1 low) — UNCHANGED vs the
   2026-12-08 sweep. `git log package-lock.json` → last touch 982bb63 (2026-11-25); zero lockfile
   changes since, so the count is advisory-DB growth, not new risk in the tree.
   Prod tree (`npm audit --omit=dev`): 16 = 1c + 9h + 6m — unchanged vs 12-08.
   Critical identified: **cross-spawn** (GHSA-ghv9-86vm-4v8m + 2 more) = Windows-only command /
   argument injection when spawning `.bat`/`.cmd` files. This stack is Linux (VPS) and the build
   target is Cloudflare Pages (Linux) → **not reachable**. Arrives dev-side via
   tailwindcss→sucrase (build-time only). ws 8.x highs (3 DoS/disclosure GHSAs) ride
   @supabase/realtime-js; the browser app uses native WebSocket → no runtime path in our bundle.
   Verdict: HARDENING / backlog — maps to existing cards, no new HIGH/CRIT class:
   t_95d6a326 (npm audit fix, non-breaking set), t_3b38dbfd (vite 6→8 major).
2. RLS coverage: script printout shows all 13 public tables rls=on → PASS, matches 12-08.
   (Policy-count leg unchanged from prior weeks; 004 v3 + 005 prod apply remain OWNER-ONLY.)
3. Port snapshot: 21 new listeners vs baseline; identified by `ss -tlnp` this run:
   - Loopback-only (127.0.0.1): chrome debug sockets (32791 33809 34205 36181 40287 44023 44551),
     hermes 8650/8651, python 7860 (pid 2468453) + 8820 (pid 2020896), 3055, 5544, weed 9333.
   - Tailnet-only (100.93.99.24 / [fd7a:…]): syncthing 22000 + 8384 + 8460 + 8470.
   - **1 real: 0.0.0.0:9455 next-server (pid 1507527) — KoraLink dev server, persists a 2nd
     week. Card t_38fc0955 already open (owner: stop it or re-bind to 127.0.0.1).** Not
     re-verified internet-unreachable this run: iptables now needs root (read denied as ubuntu);
     the 12-08 check (iptables INPUT REJECT precedes it) still stands as last evidence.
   - 11 baseline ports stopped (20129 32786 3788 8795 8899 9223×2 9327 9328 9531 9534) — benign
     churn (3788 was the social-agent dashboard, not running today).
4. Tooling SKIPs (recurring): gitleaks + trivy not installed on the VPS → card t_f4ee1721.
   CI-level gitleaks + npm audit do run in GitHub Actions (security.yml), so repo history is
   still scanned per PR/main; the VPS-local full-history gitleaks pass is the gap.

## Board / STATE deltas

- No NEW cards opened: every item maps to an existing open card (t_95d6a326, t_3b38dbfd,
  t_f4ee1721, t_38fc0955). Duplicates would be noise.
- No HIGH/CRIT finding of the new class → nothing new to escalate; 9455 owner card re-flagged.
- kanban/STATE.json open_blockers: SEC line replaced 12-08 → 2026-12-15 (full triage above).
- Commit: c903486 (staging, bookkeeping-only; origin/staging verified = c903486 after push).
- LOCK.json: absent (no live run); kanban/ tree clean post-commit.

## Decision list for Abdullah (numbered, single list in the run report)

1. t_38fc0955 (2nd week): stop the KoraLink dev server on 0.0.0.0:9455 or re-bind 127.0.0.1.
2. t_95d6a326: run the non-breaking `npm audit fix` (clears the 17 highs incl ws; the critical
   cross-spawn is Windows-only — informational, rides the same fix set).
3. t_f4ee1721: install gitleaks + trivy on the VPS so the weekly sweep stops SKIPping.
4. t_3b38dbfd: schedule vite 6→8 (breaking) in a P1 window as planned.
5. Owner call (D-050 stands): CI npm audit stays report-only; flipping to enforcing remains
   yours. The 12-08 recommendation repeats: enforce at `--audit-level=critical` first.
