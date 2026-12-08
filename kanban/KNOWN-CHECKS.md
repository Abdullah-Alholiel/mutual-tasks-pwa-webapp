# Momentum Known Checks — re-verify what was recently shipped

After every merge+deploy, the run's close-out appends one row here: what shipped, what to look
at, and a due date (usually +24h UTC). At run start, right after reading the prestate, the run
dispositions every row whose due date has passed BEFORE picking build work.

| id | added (UTC) | shipped what (PR/commit) | what to look at | due (UTC) | status | result |
|----|-------------|--------------------------|-----------------|-----------|--------|--------|
| KC-9 | 2026-12-05 | L9 external uptime probe + heartbeat (PR #57; merged to staging 67858d9 in run 52) | After the promote carries the workflow to main: confirm the 2-hourly schedule fires, one green run closes drill issue #56 (PAT can't close it), and a heartbeat older than 12h flips the probe FAIL | 2026-12-08 (re-due; needs the promote first) | open | 2026-12-07 run 52 disposition: #57 MERGED to staging; workflow fires only from the default branch, so the schedule cannot be confirmed until the owner's promote. Not verifiable this run — re-due to the day after the promote. |
| KC-10 | 2026-12-07 | Run 52 post-hold batch: #54/#55/#57/#58 merged; D-106(3) retarget (7a7335a); pinned-env redeploys 63338cfc + 17:59Z; RC re-stamped da76224; heartbeat stamp restored after the #57 squash regressed it | The retargeted release-verify has NEVER run yet (fires on the first push to main = the promote) — confirm it goes GREEN on Pages production at promote time; also confirm scheduler heartbeat beats resume committing (~2.5h cadence; last run-52 stamp 17:55Z) | 2026-12-08 | ok | 2026-12-08 run 54 disposition: HALF — heartbeat beats CONFIRMED resumed (commits 02:00Z/07:02Z/09:33Z/12:04Z/14:35Z/17:07Z on 12-08, ~2.5h cadence, stamp fresh). The release-verify half stays NOT verifiable pre-promote (fires only on push to main) — folded into the promote-time check on KC-9's successor; will re-open one combined row after the promote. |
