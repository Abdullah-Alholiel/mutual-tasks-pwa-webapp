# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-11-29T18:03:23.111Z
- Staging head: 51b26b6
- Deployed build certified: version.json commit 51b26b6 (= staging HEAD, enforced by the runner)
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":35,"total_tokens":174} desc=Conduct AI proofing for QA by November 29, 2026, at 6:02 PM. Ensure thorough tes
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke: green (the deploy script runs the full smoke before this runner)

## Commit range (main..staging)

```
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
d79f905 docs(kanban): run 34 — PR #44 merged (D-080), staging deploy next
1caf0d1 feat(ai): D-080 Workers AI REST path + IP-shaped URL bundle gate (#44)
e53c2a6 docs(kanban): run 34 started — D-080 Workers-AI REST path lane
08ba74f docs(kanban): run 33 — L7 semgrep shipped (PR #43): 8 rules, advisory until 2026-12-11, F2 latent N8N secret read fixed; staging smoke 12/12, Pages prod 12/12
95cf6a5 feat(ci): semgrep advisory workflow + momentum ruleset (L7 A3) + F2 latent-secret fix (#43)
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
