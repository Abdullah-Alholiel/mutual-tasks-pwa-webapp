# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-12-13T22:52:45.649Z
- Staging head: 5030258
- Deployed build certified: version.json commit 5030258 (= staging HEAD, enforced by the runner)
- Full smoke: PASS at commit 5030258
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":29,"total_tokens":168} desc=Complete AI proofing for QA by December 13, 2026, at 10:51 PM.
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke source: stamp

## Commit range (main..staging)

```
5030258 docs(kanban): run 64 — started
d281ca2 chore(monitoring): heartbeat beat 2026-12-13T20:33:44Z
a59299b fix(security): minimize PII pulled on other-user reads (users directory, client half) (#66)
a1436d6 chore(monitoring): heartbeat beat 2026-12-13T15:31:37Z
d0626e5 chore(monitoring): heartbeat beat 2026-12-13T13:00:35Z
03d9b18 chore(monitoring): heartbeat beat 2026-12-13T10:29:24Z
08ec394 chore(monitoring): heartbeat beat 2026-12-13T07:58:21Z
aef866e chore(monitoring): heartbeat beat 2026-12-13T02:56:07Z
11d63ca chore(monitoring): heartbeat beat 2026-12-13T00:24:54Z
4615abe docs(kanban): run 63 — PR #65 merged (7b31d65), semgrep test flake fixed, RC stays valid
7b31d65 test(semgrep): scan fixtures once in beforeAll to kill the CI timeout flake (#65)
cb002ed docs(kanban): run 63 — started
22bf969 chore(monitoring): heartbeat beat 2026-12-12T21:53:52Z
4a27dad chore(monitoring): heartbeat beat 2026-12-12T19:22:40Z
bc49e27 docs(kanban): run 62 — final staging-ahead count (202)
1936366 docs(kanban): run 62 — PR #64 merged (927eef3), RC re-stamped, KC-15 ok, KC-13 re-dispositioned
919a6b1 chore(acceptance): run 62 RC re-stamped on 927eef3 (PR #64 merged) — spaced acceptance green x2, SMOKE_OK=1 stamp
927eef3 fix(notifications): apply the in-session dedup guard to createMany (#64)
9a90fd7 docs(kanban): run 62 — started
4d21743 chore(monitoring): heartbeat beat 2026-12-12T16:51:38Z
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
