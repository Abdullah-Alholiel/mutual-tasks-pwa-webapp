# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-12-02T22:34:55.141Z
- Staging head: dd5f935
- Deployed build certified: version.json commit dd5f935 (= staging HEAD, enforced by the runner)
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":34,"total_tokens":173} desc=Review and validate the AI proof by December 2, 2026, at 10:33 PM. Ensure all el
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke: green (the deploy script runs the full smoke before this runner)

## Commit range (main..staging)

```
dd5f935 test-evidence: working D-097 browser-proof script (mobile projects flow; PR #51 carried the first draft that dead-ended on the desktop menu path)
4850179 docs(kanban): run 42 checkpoint — PR #51 opened (a5aacea), reviewer fixes 5c79423, merged ecf5f14
ecf5f14 fix(realtime): stop raw-row cache poisoning — D-097 due-today crash (#51)
5f479b1 docs(kanban): run 42 started — D-097 P0 due-today crash lane (D-097/D-098 rows, run-41 probe evidence committed)
5cb8f80 docs(kanban): run 41 started — D-095 crash lane continuation
531e375 docs(kanban): automated close-out — previous run died mid-run
b7ac97a docs(kanban): D-095/D-096 worker-request rows (run-40 crash claim + finish G2/close-out)
77c5b2a G2: public landing page at / for signed-out visitors (D-047/D-093/D-096) (#50)
7aae1b4 chore(kanban): weekly security sweep 2026-12-01 — SEC blocker refreshed (2c+16h dev tree, prod tree unchanged 1c+8h, port-diff triaged benign)
fa9a480 docs(kanban): run 40 checkpoint — STATE last_run=40
a4d8c0f docs(kanban): run 40 started — G2 landing lane (D-093)
b5c4a00 docs(kanban): run 39 — housekeeping notes appended (worktrees flagged, deliver path)
1724d4f docs(kanban): run 39 — PR #49 merged (004 v3, D-091), run 38 closed (D-094), RC refreshed on 9a4c310
9a4c310 docs(kanban): run 39 checkpoint — run 38 close-out (D-094); owner-session D-093/D-094 rows
fa9d9e8 D-091: migration 004 v3 (set-based RLS, own-token sessions, 004b/c/d folded) + acceptance step 6 refocus/refetch (#49)
6427d28 docs(kanban): run 38 started — D-091 lane (004 v3 rebuild), owner-session D-091/D-092 rows committed
5db4857 docs(kanban): run 37 — record worktree-lane deviation rationale
57a4f36 docs(kanban): run 37 — L4d ticked + RELEASE-CANDIDATE.md (PR #48 + aiProof sys fix); D-084 superseded, D-089/D-090 resolved; 005-not-applied correction
51b26b6 docs(kanban): acceptance artifacts — pre-fix run (aiProof false-FAIL, engines 8/8 x2, cleanup ZERO)
62b4273 fix(acceptance): aiProof DESC extraction imported json but not sys — proof could never PASS (run 37)
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
