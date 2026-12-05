# Momentum Known Checks — re-verify what was recently shipped

After every merge+deploy, the run's close-out appends one row here: what shipped, what to look
at, and a due date (usually +24h UTC). At run start, right after reading the prestate, the run
dispositions every row whose due date has passed BEFORE picking build work.

| id | added (UTC) | shipped what (PR/commit) | what to look at | due (UTC) | status | result |
|----|-------------|--------------------------|-----------------|-----------|--------|--------|
| KC-9 | 2026-12-05 | L9 external uptime probe + heartbeat (PR #57, OPEN per merge-hold; heartbeat beat 3af40b3 already on staging; watchdog steps 0+2d live in profile scripts) | After the promote carries the workflow to main: confirm the 2-hourly schedule fires, one green run closes drill issue #56 (PAT can't close it), and a heartbeat older than 12h flips the probe FAIL | 2026-12-07 | open | |
