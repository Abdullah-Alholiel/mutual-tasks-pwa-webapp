# RELEASE CANDIDATE

Generated automatically by scripts/acceptance (D-045 part 3).
Promotion itself stays OWNER-APPROVED — this file is only the ready-to-promote signal
that turns into the owner's "Promote Momentum to production?" card.

- Time: 2026-12-26T23:01:44.530Z
- Staging head: 4f5256c
- Deployed build certified: version.json commit 4f5256c (= staging HEAD, enforced by the runner)
- Full smoke: PASS at commit 4f5256c
- Signed-in AI proof: PASS — aiProof: PASS provider=workers-ai usage={"prompt_tokens":139,"completion_tokens":26,"total_tokens":165} desc=Complete AI proofing for QA by December 26, 2026, at 11 PM.
- Due-today probe: PASS — due-today create + Home/Projects revisit, clean + stale-cache rounds
- Acceptance: last two runs green (both engines, EN+AR, zero-leftover cleanup, AI proof)
- Smoke source: stamp

## Commit range (main..staging)

```
4f5256c test(acceptance): D-147 leave/remove companion + live API-shape probe; KC-30 re-due (run 90)
cdb8c14 docs(kanban): automated close-out — previous run died mid-run
9821f29 chore(monitoring): heartbeat beat 2026-12-26T20:55:58Z
ba7e469 chore(monitoring): heartbeat beat 2026-12-26T18:23:56Z
2ac214c fix(projects): removeParticipant selects real key columns; leave/remove failures toast (D-147) (#90)
deec6ab docs(kanban): run 89 — started (D-147 P0: leave/remove member broken)
3f0e844 chore(monitoring): heartbeat beat 2026-12-26T15:52:44Z
52fe8ce chore(monitoring): heartbeat beat 2026-12-26T13:21:41Z
fe05794 chore(monitoring): heartbeat beat 2026-12-26T10:50:29Z
0db5849 chore(monitoring): heartbeat beat 2026-12-26T08:19:26Z
4ae1f0b docs(kanban): owner requests D-145, D-146, D-147 from the Life OS dispatcher
276c8ff chore(monitoring): heartbeat beat 2026-12-26T05:48:13Z
5a838e2 chore(monitoring): heartbeat beat 2026-12-26T03:17:10Z
0be4102 chore(monitoring): heartbeat beat 2026-12-26T00:45:55Z
b0ea11f docs(kanban): run 88 — PR #89 merged (D-144 Sentry paragraph + gitleaksignore), RC re-certified on 31040ab, KC-31
31040ab docs(legal): D-144 Sentry paragraph EN+AR + gitleaksignore fingerprints (#89)
69a0fbc docs(kanban): run 88 — started (D-144: Sentry paragraph + gitleaks ignore)
4864543 chore(monitoring): heartbeat beat 2026-12-25T22:14:52Z
2c8c3a8 chore(monitoring): heartbeat beat 2026-12-25T19:43:33Z
e429e86 docs(kanban): run 87 — PR #88 merged (release-verify retry guard), KC-30 opened, D-143 done
```

## Plain-language change list

See the latest kanban/RUNS report for the human summary of every commit above.
