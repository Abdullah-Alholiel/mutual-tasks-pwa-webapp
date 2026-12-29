# Security sweep — 2026-12-29 10:30 UTC (Tue weekly, read-only, no fixes in this job)

Scope: weekly sweep per momentum-security-audit (momentum profile). Evidence: script output
`~/.hermes/profiles/momentum/cron/output/security-sweep-2026-12-29_1030.txt` + re-verification
commands below. Board: momentum-factory. Precedent: 2026-12-22 sweep (e3adeec).

## Triage of the 3 script findings

1. npm audit FULL tree: 39 vulns (3 critical + 17 high + 18 moderate + 1 low) — **UNCHANGED
   vs 12-22** (same 3c+17h). Advisory-DB growth w/w ≈ 0; ZERO package-lock changes since
   982bb63 (11-25) — no new code risk merged into the tree.
   Prod tree (`npm audit --omit=dev`): 16 = **1c + 9h + 6m — UNCHANGED vs 12-08 / 12-15 /
   12-22** (2026-12-01 baseline was 1c+8h → +1 high since, advisory-DB growth, not a merge).
   The three criticals, all standing (details in the 12-22 report):
   - **cross-spawn 7.0.6** — Windows-only command/argument injection via chain
     tailwindcss→sucrase→glob→foreground-child→cross-spawn; VPS and Cloudflare Pages build
     are Linux → not reachable. Fix non-breaking.
   - **vite 5.4.21** (dev-server path-traversal GHSAs) — fix = major bump → card
     t_3b38dbfd (dev-only surface; prod deploys a static `vite build` bundle).
   - **vitest 4.0.17** (@vitest/mocker UI-server file-read/exec) — CI runs plain
     `vitest run`, no UI server; fix non-breaking → covered by t_95d6a326 set.
   Prod-tree highs (all advisory-DB growth since 12-01, all `fixAvailable` non-breaking):
   postcss 8.5.6 (DIRECT, ≤8.5.22), nanoid ≤3.3.17 (via supabase-js chain), picomatch,
   brace-expansion, minimatch 7.x, lodash 4.17.23, react-router 6.30.3 (open-redirect
   class — no attacker-controlled redirect target in src, hardening note), ws 8.18.3 (rides
   @supabase/realtime-js; the browser app uses native WebSocket), source-map-js.
   Action: numbers refreshed on card t_95d6a326 (its body still cites the 11-10 set
   incl. the removed express/proxy-addr criticals — renumber suggestion left on the card).
2. RLS coverage: all 13 public tables `rls=on` → PASS, unchanged (004 v3 + 005 prod apply
   remain OWNER-ONLY; script only reports the boolean — policy-count join still pending the
   owner-approved DB access path).
3. Port snapshot: 18 "new" listeners — **17 evidence-checked loopback (127.0.0.1) or
   tailscale-IP-only** (chrome DevTools ephemerals, hermes 8650/8651, syncthing
   22000/8384 + 8460/8470 on the tailscale interface, peer-voice 7860, pebble 8820, weed
   ports, a /tmp/chunkcheck-scratch http.server 18451). **1 real finding, persists 4th
   week: next-server v15.5.29 pid 1507527 on 0.0.0.0:9455**, cwd = koralink-factory-loop
   worktree t_73b5b0dd player-pwa standalone, up 26d10h (since 12-02 23:54). NOT
   Momentum's files — owner disposition, card t_38fc0955 (comment posted). Koralink prod
   stack 3000/3001/3002 also 0.0.0.0-bound (in baseline, same owner call). Internet
   unreachability still rests on the 12-08 iptables INPUT-REJECT check (root needed to
   re-verify); reachable only from tailscale peers.

## Tooling gaps (card t_f4ee1721, comment posted)

- gitleaks NOT installed — 5th consecutive sweep week (12-01 → 12-29). It is a dependency
  of the P1 ENFORCING security.yml spec; local sweep coverage therefore stays partial.
- trivy NOT installed — image CVE scanning (~/momentum-supabase, ~/momentum-n8n) skipped.
- Port-diff abort fix from 12-22 HELD: all sections completed this run, no exit-1.
- Port baseline not yet re-frozen to fold in koralink 3000/3001/3002 + 9455 → weekly raw
  diff stays noisy (18 rows this week, 1 real).

## CI gates (verified live)

- staging @ 6908d1f head (run-94 merges): PR Gate PASS, Security PASS, Semgrep PASS
  (runs 52402152611 / -594 / -601, 12-28 22:47Z). security.yml npm audit step remains
  REPORT-ONLY `|| true` per D-050 owner decision — note: BOARD.md line 18 and the CI
  parity spec say ENFORCING from day 1; D-050 (report-only until dev-chain debt cleared)
  is the later owner decision, and there is still **no enforce-by date on the board** for
  flipping it. Flagged for the owner decision list; not changed in this read-only job.
- main: only scheduled uptime-probe + Semgrep runs, all success. No push-triggered
  security runs on main this week (no pushes to main — correct, prod still a639872).

## Board updates

- No new cards (all 3 findings map to existing cards).
- Comments posted: t_38fc0955 (9455, 4th week), t_95d6a326 (fresh 12-29 numbers,
  prod-tree delta list), t_f4ee1721 (gitleaks/trivy 5th week, baseline re-freeze ask).
- kanban/STATE.json: SEC 2026-12-29 line APPENDED to notes (run-94 close-out had dropped
  the SEC line again — known run-80+ pattern; grep-first rule applied).

## State

- No lock file at start (clean); DECISIONS.md dirty with Life OS worker rows this morning
  → committed ONLY kanban/STATE.json + this RUNS file, per sweep rule.
- open_blockers unchanged (5): no new cards, none resolved.
