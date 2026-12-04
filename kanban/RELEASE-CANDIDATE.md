# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-12-04T17:50:15.453Z
- Staging head: 24a40d9
- Deployed build certified: version.json commit 24a40d9 (= staging HEAD, enforced by the runner)
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":28,"total_tokens":167} desc=Review AI-generated content for accuracy and coherence by December 4, 2026, at 5
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke: green (the deploy script runs the full smoke before this runner)

## Commit range (main..staging)

```
24a40d9 feat(db): 004x gate add-ons + 004y owner rulings + one-file rollback (D-101, repo truth) (#53)
c473a3a docs(kanban): run 46 started — D-107 lane (finish PR #53, re-certify RC)
1c52b46 docs(kanban): run 45 started — D-101 004x repo-truth lane
e4750f4 docs(kanban): run 44 — D-102 shipped (PR #52, reviewer CRITICAL fixed, smoke 23/23); promote RC marked stale; function-deploy card raised
eb82f92 feat(auth): server-side handle resolution for username sign-in (D-102) (#52)
9a15653 docs(kanban): run 44 started — D-105/D-106 worker-request rows, checkpoint, stray run-41 screenshot filed
6c01f52 docs(kanban): run 43 — run-42 close-out (D-099): RC regenerated on dd5f935, promote card raised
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
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
