# Security sweep — 2026-12-22 10:30 UTC (Tue weekly, read-only, no fixes in this job)

Scope: weekly sweep per momentum-security-audit (momentum profile). Evidence: script output
`~/.hermes/profiles/momentum/cron/output/security-sweep-2026-12-22_1030.txt` + re-verification
commands below. Board: momentum-factory. Precedent: 2026-12-15 sweep (87c4e39/c903486).

## Triage of the 3 script findings

1. npm audit FULL tree: 39 vulns (3 critical + 17 high + 18 moderate + 1 low) — was 37
   (1c+17h) on 12-15. Delta = **+2 critical, ZERO package-lock changes since 982bb63
   (11-25)** → advisory-DB growth, not new risk merged into the tree. The 2 new criticals:
   - **vite 5.4.21** (≤6.4.5 range; 2 GHSAs: path traversal in optimized-deps `.map`
     handling, `server.fs.deny` bypass via queries). Dev-server-only surface: production
     deploys a static bundle from `vite build`; no vite dev server is running on the VPS
     (port snapshot: nothing on 8080). Hardening note: `vite.config.ts` sets
     `server.host: "::"` — any local `npm run dev` on this shared VPS would bind
     all-interfaces pre-firewall. Fix = major bump → existing card t_3b38dbfd.
   - **vitest 4.0.17** (2 GHSAs via @vitest/mocker: arbitrary file read/exec **when the
     Vitest UI server is listening**, + path traversal via mocker redirect mock). CI runs
     plain `vitest run` (pr-gate.yml:49, jsdom, no UI server); `test:ui` is opt-in local.
     fixAvailable non-major → covered by the t_95d6a326 audit-fix set.
   Prod tree (`npm audit --omit=dev`): 16 = 1c + 9h + 6m — UNCHANGED vs 12-08 and 12-15.
   Critical still cross-spawn (3 GHSAs) = Windows-only command/argument injection; this VPS
   and the Cloudflare Pages build are Linux → not reachable (dev chain
   tailwindcss→sucrase→glob→foreground-child→cross-spawn 7.0.6). ws 8.18.3 highs ride
   @supabase/realtime-js; browser app uses native WebSocket. react-router 6.30.3
   open-redirect-class highs: no attacker-controlled redirect target in src (token/handoff
   params in Auth.tsx never feed useNavigate targets) — hardening note, unchanged.
2. RLS coverage: all 13 public tables rls=on → PASS, unchanged (004 v3 + 005 prod apply
   remain OWNER-ONLY).
3. Port snapshot: 18 new listeners vs baseline — 17 evidence-checked loopback-only
   (127.0.0.1: chrome debug sockets ×13, hermes 8650/8651, python 7860/8820/18451) or
   tailnet-only (100.93.99.24/[fd7a:…]: syncthing 22000+8384, 8460, 8470). **1 real:
   0.0.0.0:9455 next-server v15.5.29 pid 1507527, up 19d10h, cwd =
   koralink-factory-loop worktree t_73b5b0dd apps/player-pwa standalone build — THIRD
   week; card t_38fc0955 stays open.** Internet-unreachability still rests on the 12-08
   iptables check (root needed to re-verify). Also observed (baseline ports, for the
   record): koralink prod deploy stack 3000/3001/3002 bound 0.0.0.0 — outside this
   project's containers, owner disposition.
4. Tooling SKIPs (3rd consecutive week): gitleaks + trivy not installed on the VPS →
   t_f4ee1721. CI-level gitleaks + npm audit DO run in GitHub Actions; latest security.yml
   run 50922661355 SUCCESS on 2026-12-21 (run-80 head). D-137 (open, Life OS worker)
   covers the 12-21 gitleaks RED-on-main triage. Sweep-script port-diff abort (part of
   t_f4ee1721) is FIXED — this run completed all sections; card narrows to tool install.

## Board / STATE deltas

- No NEW cards: every item maps to an existing open card (t_95d6a326, t_3b38dbfd,
  t_f4ee1721, t_38fc0955). Duplicates would be noise.
- Comments posted: t_38fc0955 (3rd-week persistence + process evidence), t_f4ee1721
  (port-diff abort fixed; remaining work = install gitleaks + trivy).
- kanban/STATE.json: SEC 2026-12-22 line APPENDED to notes — CORRECTION vs plan: the run-80
  close-out had collapsed notes from an array to a single string and the 12-15 SEC line was
  no longer present to replace; SEC history restored by append. open_blockers stays 6.
- kanban/DECISIONS.md NOT committed (dirty with another worker's rows D-137/D-138).
- LOCK.json: absent (no live run).

## Decision list for Abdullah (numbered, single list in the run report)

1. t_38fc0955 (3rd week): stop the KoraLink workspace dev server on 0.0.0.0:9455 or re-bind
   127.0.0.1; same call covers the koralink prod stack binds 3000/3001/3002.
2. t_95d6a326: run the non-breaking `npm audit fix` — clears the 17 highs AND the vitest
   critical chain; vite critical needs the major bump (next item).
3. t_3b38dbfd: schedule vite 5→8 (breaking) in a P1 window — now carries 2 critical
   advisories (dev-server path traversal); the reason this backlog card exists.
4. t_f4ee1721: install gitleaks + trivy on the VPS — sweep has SKIPped them 3 weeks.
5. D-050 stands: CI npm audit stays report-only until you flip it; recommendation
   unchanged (enforce at `--audit-level=critical` first).
