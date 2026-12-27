# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-12-27T17:53:49.171Z
- Staging head: c0dfaad
- Deployed build certified: version.json commit c0dfaad (= staging HEAD, enforced by the runner)
- Full smoke: PASS at commit c0dfaad
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":29,"total_tokens":168} desc=Review AI-generated content for accuracy and coherence by December 27, 2026, at 
- Due-today probe: PASS — due-today create + Home/Projects revisit, clean + stale-cache rounds
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke source: stamp

## Commit range (main..staging)

```
c0dfaad fix(security): drop cdn.jsdelivr.net from CSP script-src (D-148) (#91)
e74caba docs(kanban): run 91 — checkpoint; record D-148/D-149 worker requests; fix run-86/89 report headers
85ca87a chore(monitoring): heartbeat beat 2026-12-27T17:05:00Z
eca2423 chore(monitoring): heartbeat beat 2026-12-27T14:33:57Z
640e5e4 chore(monitoring): heartbeat beat 2026-12-27T12:02:45Z
bb02d94 chore(monitoring): heartbeat beat 2026-12-27T09:31:43Z
a6a5294 chore(monitoring): heartbeat beat 2026-12-27T07:00:31Z
ce852bb chore(monitoring): heartbeat beat 2026-12-27T04:29:28Z
e2c6cc6 chore(monitoring): heartbeat beat 2026-12-27T01:58:11Z
1752033 chore(monitoring): heartbeat beat 2026-12-26T23:27:08Z
3184b00 docs(kanban): run 90 — recovered run 89 tail, RC re-stamped on 4f5256c, D-147 verified live
f063ca2 docs(kanban): run 90 — RC re-stamped on 4f5256c (acceptance x2 green, D-147 verified live)
4f5256c test(acceptance): D-147 leave/remove companion + live API-shape probe; KC-30 re-due (run 90)
cdb8c14 docs(kanban): automated close-out — previous run died mid-run
9821f29 chore(monitoring): heartbeat beat 2026-12-26T20:55:58Z
ba7e469 chore(monitoring): heartbeat beat 2026-12-26T18:23:56Z
2ac214c fix(projects): removeParticipant selects real key columns; leave/remove failures toast (D-147) (#90)
deec6ab docs(kanban): run 89 — started (D-147 P0: leave/remove member broken)
3f0e844 chore(monitoring): heartbeat beat 2026-12-26T15:52:44Z
52fe8ce chore(monitoring): heartbeat beat 2026-12-26T13:21:41Z
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
