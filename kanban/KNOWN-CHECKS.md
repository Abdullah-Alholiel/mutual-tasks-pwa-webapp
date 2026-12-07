# Momentum Known Checks — re-verify what was recently shipped

After every merge+deploy, the run's close-out appends one row here: what shipped, what to look
at, and a due date (usually +24h UTC). At run start, right after reading the prestate, the run
dispositions every row whose due date has passed BEFORE picking build work.

| id | added (UTC) | shipped what (PR/commit) | what to look at | due (UTC) | status | result |
|----|-------------|--------------------------|-----------------|-----------|--------|--------|
