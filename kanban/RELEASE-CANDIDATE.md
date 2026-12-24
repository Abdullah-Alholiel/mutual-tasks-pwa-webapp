# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-12-24T17:56:24.309Z
- Staging head: e263410
- Deployed build certified: version.json commit e263410 (= staging HEAD, enforced by the runner)
- Full smoke: PASS at commit e263410
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":31,"total_tokens":170} desc=Conduct thorough QA testing on the AI proof by December 24, 2026, at 17:55.
- Due-today probe: PASS — due-today create + Home/Projects revisit, clean + stale-cache rounds
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke source: stamp

## Commit range (main..staging)

```
e263410 docs(legal): privacy text matches the code (D-141) (#87)
e606ddf docs(kanban): run 85 — checkpoint (absorbs run 84 close-out leftovers)
ec73dd1 docs(kanban): automated close-out — previous run died mid-run
8e83e15 chore(monitoring): heartbeat beat 2026-12-24T16:01:25Z
1f5a23b chore(monitoring): heartbeat beat 2026-12-24T13:30:12Z
0de0ba3 chore(monitoring): heartbeat beat 2026-12-24T10:59:10Z
693fec5 chore(monitoring): heartbeat beat 2026-12-24T08:27:52Z
a4c63cc chore(monitoring): heartbeat beat 2026-12-24T05:56:50Z
adde67f chore(monitoring): heartbeat beat 2026-12-24T03:25:43Z
248646b chore(monitoring): heartbeat beat 2026-12-24T00:54:40Z
262d479 feat(observability): D-140 slice 1 — dependabot + pinned Sentry DSN path + release tag (#86)
93b498e chore(monitoring): heartbeat beat 2026-12-23T22:23:27Z
d31c8d8 chore(monitoring): heartbeat beat 2026-12-23T19:52:25Z
c4f3671 docs(kanban): run 83 — PR #85 merged (D-139 .or() sanitize), KC-21 closed, KC-27 opened, D-139/D-140 ledger rows landed
c4eb3f8 fix(security): sanitize PostgREST .or() filters in user/friend search (D-139) (#85)
928eb87 docs(kanban): run 83 — KC-21 CLOSED ok (all pre-promote legs confirmed), KC-25 dispositioned (pin 6/6; F4 built as D-139 this run)
a2fae46 docs(kanban): run 83 — started (preflight done, probe 200)
f5a15a6 chore(monitoring): heartbeat beat 2026-12-23T17:21:11Z
f401f0f chore(monitoring): heartbeat beat 2026-12-23T14:50:08Z
2c4e404 chore(monitoring): heartbeat beat 2026-12-23T12:18:56Z
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
