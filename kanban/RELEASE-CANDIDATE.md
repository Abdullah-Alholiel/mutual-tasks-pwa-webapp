# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-11-30T18:08:48.685Z
- Staging head: 9a4c310
- Deployed build certified: version.json commit 9a4c310 (= staging HEAD, enforced by the runner)
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":31,"total_tokens":170} desc=Complete AI proofing by November 30, 2026, at 6:07 PM. Ensure thorough testing a
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke: green (the deploy script runs the full smoke before this runner)

## Commit range (main..staging)

```
9a4c310 docs(kanban): run 39 checkpoint — run 38 close-out (D-094); owner-session D-093/D-094 rows
fa9d9e8 D-091: migration 004 v3 (set-based RLS, own-token sessions, 004b/c/d folded) + acceptance step 6 refocus/refetch (#49)
6427d28 docs(kanban): run 38 started — D-091 lane (004 v3 rebuild), owner-session D-091/D-092 rows committed
5db4857 docs(kanban): run 37 — record worktree-lane deviation rationale
57a4f36 docs(kanban): run 37 — L4d ticked + RELEASE-CANDIDATE.md (PR #48 + aiProof sys fix); D-084 superseded, D-089/D-090 resolved; 005-not-applied correction
51b26b6 docs(kanban): acceptance artifacts — pre-fix run (aiProof false-FAIL, engines 8/8 x2, cleanup ZERO)
62b4273 fix(acceptance): aiProof DESC extraction imported json but not sys — proof could never PASS (run 37)
a9b2e28 run 37 (D-083): route contract + 401-unauth smoke legs (#48)
21df2aa docs(kanban): run 37 started — L4d RC refresh lane (D-083); DECISIONS D-083..D-090 owner-session records
06f3698 docs(kanban): run 36 — D-082 PDPL shipped (PR #46 + #47): export endpoint + deletion runbook; signed-in export proof 200; smoke 12/12
97f7ce1 Follow-up: PGRST205 tolerance on premium_interest (run 36 live-probe fix) (#47)
ff99a19 docs(kanban): run 36 — PR #46 merged, staging deploy next
c511cae D-082: PDPL export-my-data + account-deletion runbook (#46)
f8ae49e docs(kanban): run 36 started — D-082 PDPL export + deletion runbook lane
c4fcbbc docs(kanban): run 35 — D-081 G3 shipped (PR #45): monthly AI limits + premium interest; smoke 12/12; owner steps: 005 apply, CF secrets
4b8612c docs(kanban): run 35 — PR #45 merged, staging deploy next (rebased onto f70d89b)
f70d89b G3: monthly AI limits, usage meter, premium interest (D-081) (#45)
eecb79e docs(kanban): run 35 started — D-081 G3 monthly limits lane
50ceb54 docs(kanban): automated close-out — previous run died mid-run
a8c2696 docs(kanban): run 34 — D-080 shipped (PR #44): Workers-AI REST path + IP bundle gate; owner step = set CF_ACCOUNT_ID + CF_AI_TOKEN
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
