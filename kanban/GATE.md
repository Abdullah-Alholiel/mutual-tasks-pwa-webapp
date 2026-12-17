# Momentum Merge Gate — tier path list (Andon Rule 3, D-110 / D-20261122-03)

> **PROPOSED — waiting for Claude's review.** This gate does NOT take effect until Claude
> reviews the path list and records the verdict in `kanban/DECISIONS.md`. Until then the old
> merge rules stay in force (see the momentum-factory-loop skill BUILD SELECTION). One
> OWNER-QUEUE line of kind `factory` points here. Rollback of the rules themselves: delete
> this file + `kanban/DELEGATION.md` + the skill section.

Merges to **staging** are tier-gated by path. Promotion to **main** and all production actions
stay owner-only (the SOUL standing list; owner go + AI executes). A PR is graded by its
MOST-TIERED touched path — **when a path matches two tiers, the HIGHER tier wins**
(e.g. a `.test.ts` under `functions/api/auth/` grades C, not A).
Before writing an owner question, name its kind (Andon Rule 1, `kanban/DELEGATION.md`).

| Tier | Paths (git pathspec, matched from repo root) | Merge needs |
|---|---|---|
| **A** | `docs/**` except `docs/legal/**` · `kanban/BOARD.md` · `kanban/RUNS/**` · `kanban/STATE.json` · `kanban/OWNER-QUEUE.md` · `kanban/KNOWN-CHECKS.md` · `kanban/LAUNCH-LANE.md` · `**/*.test.ts` / `**/*.test.tsx` / `**/*.spec.ts` NOT under a tier-C dir · `tests/**` NOT under a tier-C dir | green checks |
| **B** | everything not listed in A or C (application code: `src/**`, non-C `functions/api/**`, non-deploy scripts) | green checks + **a reviewer on a different model than the builder** |
| **C** | `supabase/**` (incl. `supabase/functions/**` — the live auth/edge functions) · `database/**` (all migrations incl. `database/vps-migration/**`, RLS/policies, seeds) · `src/features/auth/**` (the session model: Auth.tsx, AuthContext, useAuth) · `src/lib/supabase*` · `src/lib/auth/**` · `functions/api/_shared/**` · `functions/api/*` at the top level (caller auth, secrets, quota, error shape) · `netlify/functions/**` · `**/.env*` + `.deploy-tokens` + any secrets/env file · `.github/workflows/**` · `.github/PULL_REQUEST_TEMPLATE.md` · `.semgrep/**` · `**/Dockerfile*` · `docker-compose*` · `netlify.toml` (deploy/headers/redirects config) · `nginx.conf` · `bun.lockb` · `scripts/deploy-*` · `scripts/rehearse-*.sh` · `scripts/momentum-smoke.py` · `scripts/momentum-factory-prestate.py` · `scripts/run-closeout.py` · `scripts/run-release-smoke.py` · `scripts/acceptance/**` · `scripts/delete-user-data.py` · `package.json` · `package-lock.json` (supply chain) · `vite.config.ts` · `vitest.config.ts` · `tsconfig*.json` · `public/_headers` · `public/_redirects` · `_routes.json` · `wrangler.toml` / `wrangler.jsonc` (CSP + Pages config, if/when present) · `AGENTS.md` · `.hermes.md` · `docs/skills/**` (agent rule files) · `kanban/DECISIONS.md` · `kanban/GATE.md` · `kanban/DELEGATION.md` · `docs/legal/**` | all of B, **plus a rollback line in the PR**, plus a run-report line under "Tier C merged" |

**Rule-file owner gate:** any edit to `kanban/GATE.md`, `kanban/DECISIONS.md`, or
`kanban/DELEGATION.md` additionally needs an explicit owner go in chat (these files change
the factory's own rules — a cross-model reviewer alone is not sufficient). Routing a run's
routine report/ledger append through those files is exempt; CHANGES to their rules are not.

**Automatic escalations (any PR):**
- An added line containing a secret-like string (`sk_`/`key=`/`token=`/`password=` patterns,
  `-----BEGIN`, `Bearer `, `postgres(ql)://` URIs), `sudo`, `curl | sh`, or `0.0.0.0`
  (listening-host guard; may false-positive on docs prose — reviewer notes it) → tier C.
- Legal-copy edits inside `src/features/pages/legalContent.ts` or `landingCopy.ts` (the `legal`
  / landing claim namespaces) are tier C **by discipline** even though the path grades B —
  reviewers must check the diff for legal keys and grade accordingly.
- PR >500 changed lines → split, or add a second reviewer.
- PR >1,000 changed lines → listed for the owner in the run report.

**Reviewer-model rule (tier B):** the builder is the session model (currently
`glm-5.3-flash` via zai). The ONE accepted different-model lane for factory-built code is
the **tier-2 `claude -p` pass or a zeroshot (Claude) lane review** — PR-Agent's zai GLM
review and the in-run Reviewer A/B dispatch (glm-5.3-flash) are SAME-model-family and do
NOT satisfy tier B when the builder is glm-5.3-flash. (When CI's PR-Agent is the only
review on a tier-B PR built by glm, the run must add a `claude -p` verdict before merge.)

**Rollback-line template (tier C PRs):**
> Rollback: `git revert <merge-sha>` on staging → rebuild → redeploy the Pages preview
> (pinned-env build per the factory-loop PITFALLS) — or "N/A, no runtime surface" for
> docs/CI-only tier-C PRs. If a migration rode the merge: migrations are applied to the
> self-hosted Supabase out-of-band and are OWNER-GATED on prod — reverting the code does NOT
> roll back the DB; state the DB impact explicitly here and reference the pre-change
> `~/backups/momentum/` dump (daily pg_dump, 14-day retention).

Adopted in principle: D-20261122-03 (owner: "Adopt all three", 2026-11-29) · built by run 47
(D-110, owner 'Continue' 2026-12-04) as PROPOSED. **Not in force** until Claude's review lands
in `kanban/DECISIONS.md`.
