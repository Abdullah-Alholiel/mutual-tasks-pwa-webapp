# LAUNCH-LANE.md — the order of work until Momentum is in production

Plan of record: `~/projects/life-os/readiness/momentum-production-plan.md` (6 conditions C1–C6).
This file is only the ORDER. Every run takes the first unchecked item it can finish; if that item
waits on the owner, take the next one and say so in the report. Tick an item (`[x]`) only with
proof (PR number, commit, smoke output). Polish and non-lane board rows come after the lane.

Order set 2026-11-13 by the owner ("Cloudflare first") after a live debugging session found that
the app could not be used at all: wrong database key in the build (fixed the same day), sign-in
emails failing, and Netlify unreachable on Saudi home and mobile networks.

Gate for every run: `python3 ~/.hermes/profiles/momentum/scripts/momentum-smoke.py` — a FAIL on
production outranks the lane.

## Lane

- [ ] L0 · Sign-in screen is INVISIBLE on a real iPhone (owner, iOS 26.6 Safari, 2026-11-13: "plain
      dark blue, nothing loads"; the phone did load the code and its database calls returned 200).
      UPDATE 2026-12-31 run 99: NOT REPRODUCED on current staging build — chromium 390x844
      (Webkit OS libs absent on this VPS, so weaker engine than the owner's Safari): cold visit
      AND SW-controlled repeat visits both show the Sign-in trigger fully visible in ~0.18 s,
      page paints complete (screenshots /tmp/l0-run99/, archived evidence in the run-99 report).
      The 11-13 report predates the Netlify→Pages cutover and many bundle changes. NOTE: a real
      iOS Safari repro stays owner-device-only — if the owner still sees a blank dark-blue
      screen on the CURRENT staging URL, the next step is his Safari version + a screenshot;
      otherwise this row is a candidate to close as stale-at-the-promote (dev-only re-check
      then).
      Evidence from Claude's Safari-family test (Playwright WebKit in the
      `mcr.microsoft.com/playwright:v1.62.1-noble` container): the page text is in the DOM but its
      framer-motion wrappers sit at opacity 0 / 0.002 while the service worker installs and
      precaches (36 files, 2.3 MB); visible only after `controllerchange` (~6 s on the VPS, 1.8 s
      with `/sw.js` blocked; Chromium is fine at 1.3 s). On a slower phone it can last far longer.
      Fix direction: first paint must not depend on a JS animation (no `initial={{opacity:0}}` on
      page-level wrappers, or a CSS fallback that forces opacity 1 after a short delay), and the
      service worker must not stall the page (register after first render / on idle).
      Proof: time-to-visible under 2 s in WebKit with the service worker allowed, plus the
      owner's phone. The preview currently carries an opt-in diagnostic panel (`?diag=1`, injected by
      Claude into the deployed index.html only, not in the repo); the owner's readout goes here.
      UPDATE 2026-11-22 run 24: CODE SIDE DONE on staging (PRs #31 + #32). WebKit against prod
      measured the residual after PR #13 (DOM 0.93s, visible 7.83s — the load-time SW install
      still froze the entrance window) and both fixes landed: SW now registers on TRUE IDLE
      (#31: requestIdleCallback capped 2.5s / first interaction / fallback; 10 unit tests), and
      the sign-in entrance no longer hides behind a JS animation (#32: opacity removed from the
      4 entrance initial props). Proof on the staging preview: cold 1.09s, SW-controlled repeat
      0.82s (2s bar), full smoke 12/12, JSON + screenshots in
      kanban/RUNS/20261122T2233Z-run24-evidence/. REMAINING for the tick: owner-approved promote
      (production still serves the pre-fix bundle), the owner's iPhone check, D-063 ?diag=1
      readout. Follow-up noted: same opacity-initial pattern exists on post-sign-in screens
      (harmless there today — SW registers before those render; bundle with L6 or a polish slot).

- [x] L1 · Sign-in works end to end. Today `auth-magic-link` answers `success: true` while
      `send-email` fails with 500 (MailJet keys are empty in `~/momentum-supabase/.env`), so no
      link ever arrives. Factory: return a real error when the email send fails, show it on the
      auth screen, add a unit test. Owner-only: put the MailJet keys on the VPS (asked 2026-11-13).
      Proof: smoke `mail keys` PASS + one real sign-in with a test account on staging.
      UPDATE 2026-11-13 14:46 UTC: owner part DONE (keys set, functions container recreated, a real
      request-login returned MailJet `Status: success`, smoke 15/15). Factory part still open:
      real error when the send fails + auth-screen message + test.
      UPDATE 16:42 UTC: sign-in links now point at the Cloudflare staging address (functions APP_URL,
      owner go). Claude completed a full sign-in there in a phone-sized browser (dashboard renders).
      At cutover APP_URL must move to the Pages production address.
      DONE 2026-11-14 run 7: PR #14 merged (squash ad30096) — auth-magic-link request-login AND
      request-signup now return 502 {success:false,error} when the send fails (never success:true);
      not-configured gets its own message; dev-facing fallback copy fixed in src/lib/auth/auth.ts
      (3 sites); 10 unit tests on the delivery mapper. Deployed to the VPS functions container
      (volume sync + recreate) and verified live: {} → 400 Invalid action (boot + shared import OK),
      unknown user → honest 404 (fail branch). Smoke 21/21 incl. mail keys. Client already showed
      toast.error(result.error) — no UI change needed. Real sign-in with a real inbox = owner
      session's 2026-11-13 16:42 staging sign-in + real MailJet send (keys owner-set).
- [x] L2 · Cloudflare Pages port (plan item A5): `functions/` (4 functions), `_headers`,
      `_redirects`, CSP without `unsafe-eval` and the n8n host, `sourcemap: false`; preview on
      `*.pages.dev` serving `staging`. Owner-only: create the Pages project (asked 2026-11-13).
      New origin must be added to the gateway CORS list and `APP_ORIGIN_ALLOWLIST` (ask Claude for
      the gateway part: VPS change). Proof: smoke PASS against the pages.dev preview URL.
      UPDATE 2026-11-13 16:10 UTC (Claude with the owner): Pages project `social-momentum` EXISTS
      (Direct Upload type, production branch `main`, address `social-momentum-8zq.pages.dev`).
      Staging cd2ddac is live as a preview at https://staging.social-momentum-8zq.pages.dev
      (static app only; full smoke 11/11; gateway CORS already allows both pages.dev origins).
      Deploy = build, delete `dist/**/*.map`, then
      `npx wrangler@4 pages deploy dist --project-name social-momentum --branch staging`
      with CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID from the profile .env (token: Pages only).
      Never deploy `--branch main` (= Pages production) without the owner's go.
      Still open for the factory: port the 4 functions to `functions/`, `_headers`, `_redirects`,
      CSP, `sourcemap: false`, `APP_ORIGIN_ALLOWLIST`; today `/api/*` on Pages returns the app's
      HTML, so AI generation and push do not work there yet.
      DONE 2026-11-14 run 8: PR #15 merged (squash 61b0fdf, follow-ups df92e78 on staging) —
      4 Pages Functions live under `functions/api/*` (import the Netlify handler modules
      VERBATIM behind a Request bridge — parity is structural), hardened `_headers` (CSP without
      unsafe-eval/n8n-host) + `_routes.json` generated into dist/ post-build, `PAGES_BUILD=1`
      sourcemap:false, both pages.dev origins in APP_ORIGIN_ALLOWLIST. Deployed with wrangler
      (--branch staging) and verified: /api probes answer exact handler JSON (400/401), hardened
      CSP served, FULL SMOKE 11/11 PASS on https://staging.social-momentum-8zq.pages.dev
      (incl. real-browser render + no rejected DB calls). Owner part still open (D-007): set the
      Pages project env vars so AI/push work end-to-end on Pages. NOTE for future local builds:
      never build with repo-`~/.env`/shell VITE_SUPABASE_* set — repo .env carries dev values
      (http://145.241.109.213:8001 + a publishable key) that poison the bundle; build either with
      the prod client config exported (anon key from the live bundle, never from repo .env) or on
      Netlify/CF CI. Caught by the smoke test on the first deploy, fixed same run.
- [x] L3 · Release checks use the smoke test (Life OS D-20261113-35): `release-verify` and the
      post-promote probe run `momentum-smoke.py`; add a pr-gate bundle check for a key/address
      mismatch. Proof: workflow file + a red run on a deliberately wrong key.
      DONE 2026-11-15 run 9: PR #16 merged (squash d6b3b2b) — release-verify.yml (push to main +
      workflow_dispatch) runs the smoke HTTP legs against production from CI via
      scripts/run-release-smoke.py; pr-gate bundle step scripts/check-bundle-config.mjs dist --ci
      (fails on multi-address/key, chunk mix, non-anon role, cloud/VPS class mismatch = the
      2026-11-13 incident). Red proof: poisoned local build (cloud key vs VPS address) → gate
      exit 1 + 4 synthetic unit red proofs; CI gate PASS on the PR; CI smoke runner 14/14 live
      vs production + pages preview; vitest 131/131; tsc 97 = baseline; full smoke 21/21 after
      merge. Browser leg + mail-keys stay VPS-side (momentum-smoke.py), documented in-file.
- [x] L4 · Push script can never block the app (Life OS D-20261113-36): load OneSignal after first
      render with a timeout. Proof: browser test with `cdn.onesignal.com` hanging still renders.
      DONE 2026-11-16 run 11: PR #17 merged (squash 14309c4) — OneSignal <script defer> removed
      from index.html; react-onesignal reachable ONLY via dynamic import (sdkLoader.ts), load+init
      raced against a 2s cap, sticky per-visit failure, scheduleOneSignalInit on idle (4s cap);
      11 unit tests incl. the hanging-CDN contract. Real-browser proof on the staging preview:
      hanging CDN → sign-in visible at 0.81s/1.57s (two deploys), reachable CDN → window.OneSignal
      @0.7-0.8s (push keeps working); full smoke 21/21 twice. Companion: D-029 diag panel now
      ships in the repo (public/diag-panel.js + diag-worker.js, ?diag=1 opt-in) so factory
      deploys can no longer delete it. NOTE: local Pages builds must also export
      VITE_ONESIGNAL_APP_ID (public app id, extractable from the live prod bundle) — without it
      push silently stays "not configured" on that build.
- [x] L4b · HOSTING SWITCH pulled forward (owner decision 2026-11-15, Life OS D-20261115-11: "finalise the
      migration to Cloudflare"). Production moves to Cloudflare Pages right after L3 and L4, not at the
      end of the lane. Netlify cannot be reached on Saudi home/mobile networks and has no users, so
      it protects nothing. Factory steps, in order:
      (1) Short cutover report in kanban/RUNS (what differs Netlify -> Pages, smoke output on the
          staging preview, a real AI description call and a sign-in on the preview, rollback steps).
      (2) Life OS card "Promote Momentum to Cloudflare production?" is raised by Claude from that
          report; the owner checks staging on the phone and answers in the portal.
      (3) ONLY after the owner's yes lands in DECISIONS.md: PR staging -> main, merge, build with the
          prod client config, `wrangler pages deploy dist --project-name social-momentum --branch main`,
          full smoke on https://social-momentum-8zq.pages.dev, report.
      (4) Ask Claude (VPS change) to switch functions APP_URL to the production address.
      (5) Netlify stays untouched as fallback for 48 h; retiring it is a separate owner yes.
      Pages function settings (secrets) are set by the owner with
      `~/.hermes/profiles/momentum/scripts/set-pages-secrets.sh` (add a secret:
      `--add NAME`; attach the Workers AI binding: `--ai-binding preview|production`
      — the binding lives in deployment_configs.<env>.ai_bindings {"AI":{}}, NOT in
      env_vars, so the plain env-var PATCH never sets it; dashboard: Pages > Settings
      > Bindings); never read or print them. Binding/env changes apply from the NEXT
      deployment of that environment.
      Night rollback is pre-authorised (deploy-level only): redeploy the previous good deployment.
      UPDATE 2026-11-15 13:30 UTC (Claude with the owner): Pages function settings are SET for preview
      and production (9 each, via the owner's helper run). Staging redeployed with them. A real
      `/api/ai-generated-description` call with a valid session returns 502 "AI service unavailable":
      n8n answers 403 to a wrong `x-momentum-secret` and the owner no longer knows the value (n8n
      admin login lost). Waiting on the owner's choice (rotate the secret on both sides, or reset the
      n8n login). Do NOT try to read n8n credentials. Until fixed, AI generation fails on Pages; the
      cutover report must say so.
      DATA: the VPS database now holds the real accounts copied from the old cloud project
      (16 users, 18 projects, 321 tasks). It is production data from now on: no test writes, no
      truncation, staging-only rules for anything that mutates rows.
      REAL-PHONE EVIDENCE for L4: on the owner's iPhone the deferred OneSignal script delayed the app's
      start by 5.4 s on a first load (page parsed 5.42 s, first app content 5.45 s).
      DONE 2026-11-22 run 23 (steps 1–3; owner go D-064 "do it" + D-066 order): (1) cutover report
      written run 21. (2) owner decision D-064 landed 2026-11-22. (3) PR #30 (merge commit a639872)
      merged staging→main — CI green, release-verify + security PASS on main post-merge; production
      deployed to Cloudflare Pages --branch main with the pinned-env build (deployment 8dc06f40,
      chunk index-BWrObEOX.js): STRICT bundle gate clean, secret sweep clean, served-bundle grep
      0 secrets / 0 netlify hosts, FULL SMOKE 12/12 PASS on https://social-momentum-8zq.pages.dev
      INCLUDING "signed-out visitor downloads no user data" (the check Netlify prod has been
      failing since 2026-11-11) + behavioral probes (unauth push 401 JSON, AI endpoint 400
      function JSON, served hash stable). Cloudflare Pages IS production as of 2026-11-22
      17:45 UTC. STILL OPEN here: step 4 (functions APP_URL → production address, Claude/VPS
      change) and step 5 (Netlify untouched as fallback 48 h; retirement = separate owner yes).
      NEXT after this item per D-066: apply 004 on prod right after (owner-only: fresh dump →
      quiet window → 004 → live gateway header probe → 24 h watch).
- [x] L4c · AI without n8n: the two AI calls run on Cloudflare Workers AI through the Pages binding
      `AI` (owner 2026-11-16; Life OS D-20261115-13 has the full spec). Preview binding is attached.
      DO THIS BEFORE L4b's cutover report (owner wants AI working at the switch): right after the
      'signed-out visitor downloads no user data' fix. It is de-risked: Claude ran the real prompts on
      Workers AI on 2026-11-16 (valid project JSON on three models, good EN + AR descriptions).
      READ FIRST: ~/.hermes/profiles/momentum/plans/ai-port/README.md (results, model picks, recipe)
      and n8n-workflows.json next to it (the prompts to port; no credentials).
      ADDED 2026-11-16 20:10 UTC (owner): L4c now includes (a) an OpenRouter free-model backup, used
      only when Workers AI fails or its free daily allowance is spent (`OPENROUTER_API_KEY` is saved
      on Pages for preview and production; never read it), (b) a clear "AI help is back tomorrow"
      message in EN + AR when everything is exhausted, (c) measured neurons per call and calls per
      day in the report. Details: README steps 7, 9 and 10. Proof: staging description + project
      generation work with n8n stopped, and a forced Workers AI failure is answered by the backup.
      The `AI` binding is attached to PRODUCTION as well (owner go, 2026-11-16 20:11 UTC); it applies
      from the next production deployment.
      DONE 2026-11-20 runs 19-20: PR #28 merged (squash 14bdbf9, run 19): aiProviders.ts chain
      (Workers AI binding primary → OpenRouter free-model fallback behind AI_FALLBACK_ENABLED/
      AI_FALLBACK_MODEL → legacy n8n preserved byte-for-byte for Netlify prod), prompts ported
      verbatim + same-language line, server-side validation/clamping, F5 increment kept,
      AI_EXHAUSTED → 503 + localized EN/AR message, 45s client timeout, workerd object-binding
      passthrough fix; 21 unit tests, reviewer fixes (chain deadline 40s < client 45s, icon/color
      allowlist, exhaust matcher). Run 20 tail (run 19 died before closeout): pinned-env deploy of
      the L4c build to the staging preview, full smoke 12/12, live probes (401 unauth on the AI
      endpoint; env.AI + openrouter.ai present in the served function bundle). STILL OPEN (moves to
      L4d + the L4b cutover report): signed-in generation proof with measured neurons + forced-
      fallback drill — needs the qa-bot test account (L4d) or an owner-session sign-in.
- [x] L4d · Scheduled acceptance tests on staging + RELEASE-CANDIDATE.md for the owner's promote card
      (owner 2026-11-16; spec in the DECISIONS.md row "Scheduled acceptance tests on staging").
      DONE 2026-11-29 run 37: the D-075 bar met mechanically — aiProof blocker resolved by the
      owner session (D-085: CF_ACCOUNT_ID + CF_AI_TOKEN set on both Pages envs; REST path PR #44
      needs no binding), plus a run-37 runner fix (62b4273: aiProof DESC extraction imported json
      but not sys — the proof could never PASS since the line shipped; every post-REST-path
      "aiProof FAIL" was a false negative). TWO GREEN RUNS 10 min apart on deployed 51b26b6 ==
      staging HEAD: 17:51:43 + 18:02 UTC — aiProof PASS both (workers-ai,
      @cf/mistralai/mistral-small-3.1-24b-instruct, usage 168/174 tokens), engines chromium 8/8 +
      webkit 8/8 both, cleanup ZERO both, deploy freshness enforced both. RELEASE-CANDIDATE.md
      auto-written 18:03:23Z (commit range main..51b26b6 = 18 commits, RC → the owner's promote
      card). Full smoke 23/23. The forced-fallback drill (AI_PROVIDER_MODE = Pages env change)
      stays owner-side. NOTE for the promote: production lacks export-user-data +
      premium-interest functions until it (run-37 PR #48 route contract; prod answers 405-empty
      on those two paths today), and 005 premium_interest is NOT yet applied on prod
      (premium_interest table absent, read-only check 18:05 UTC 2026-11-29) — the Get Premium
      button answers a generic error on ALL deploys until 005 lands (open in OWNER-QUEUE).
      UPDATE 2026-11-25 run 30 (owner-blocked, mechanically): the D-075 contract's signed-in AI
      proof FAILS on BOTH acceptance runs this run (204-empty from the legacy n8n branch —
      netlify/functions/ai-generated-description.ts:205-207 — meaning the Workers-AI `AI` binding
      is STILL not reaching the Pages functions; the run-29 owner action is not done). Everything
      else is green on the FINAL head d1b5633: engines 8/8 Chromium + 8/8 WebKit, cleanup ZERO,
      freshness gate OK, smoke 12/12. The suite correctly withholds RELEASE-CANDIDATE.md
      (last2green=false). The moment the owner re-attaches AI + OPENROUTER_API_KEY and staging is
      redeployed, ONE more acceptance run that passes aiProof + one more 10 min later = RC
      auto-writes and L4d ticks (runner logic already in place).
      UPDATE 2026-11-26 run 31 (re-blocked WITH PRECISION): the owner's attach DID land (project
      level, both envs, API-verified) but a fresh deploy carrying it (4cddc582, smoke 12/12)
      still answers 204-empty on the signed-in probe — project-level ai_bindings does not reach
      Direct Upload deployments of this project. Runner is NOT the blocker; three resolution
      paths in OWNER-QUEUE.md (dashboard re-entry / wrangler.toml owner call / Cloudflare
      question). One green acceptance run + one 10 min later after ANY of them lands = RC.
      UPDATE 2026-11-27 run 34: the blocker now has a factory-side fix — PR #44 shipped the
      Workers-AI REST path (D-080): AI works on Direct Upload deploys once the owner sets two
      Pages secrets (CF_ACCOUNT_ID + CF_AI_TOKEN, staging + production). After the secrets land
      + one staging redeploy, ONE green acceptance run + one 10 min later = RC auto-writes and
      L4d ticks. The three binding paths in OWNER-QUEUE become optional.
      UPDATE 2026-12-10 run 59: RC RE-STAMPED on 2481e2d content (certified HEAD 6694376) —
      staged acceptance 22:34Z + 22:49Z green (engines 8/8 ×2, cleanup ZERO, aiProof workers-ai
      PASS) + fresh full smoke 12/12 + SMOKE_OK=1 final run → RELEASE-CANDIDATE.md regenerated
      22:52Z. Promote card answerable for 2481e2d (id corrected run 97/D-154: the open card is
      D-20261222-05, default Not yet — D-20261203-07 was DONE 2026-12-17); tick stays gated on the
      owner-approved promote (same precedent as L0/L10).
      UPDATE 2026-12-22 run 82: RC RE-STAMPED on 063e98f — first deploy since PR #84
      (the email-match removal) rode staging. Pinned-env deploy + smoke 12/12, spaced
      acceptance ×2 green (22:34Z + 22:45Z, engines 8/8 ×2, due-today 6/6 ×2, cleanup
      ZERO, aiProof workers-ai PASS). Promote card answerable for
      **063e98f** (id corrected run 97/D-154: open card = D-20261222-05, default Not yet;
      D-20261203-07 DONE 2026-12-17); tick stays gated on the owner-approved promote. staging-ahead=95.
      Promote card is SAFE TO ANSWER for 063e98f.
      UPDATE 2026-12-11 run 60: RC RE-STAMPED on 7753a7f (spaced 17:59Z + 18:11Z green, engines
      8/8 both, cleanup ZERO, aiProof workers-ai PASS) — and the run-59 SMOKE_OK runner gap is
      FIXED (PR #63): both runs resolved SMOKE_OK from the deploy script's stamp file
      (smoke.source=stamp in ACCEPTANCE.json), no hand export. Month-end gotcha found+fixed:
      qa-bot's 20/mo AI quota 429s the aiProof — the suite now self-resets its own usage rows
      (DECISIONS.md D-116, owner-optional, 48h veto). Promote card is SAFE TO ANSWER for
      **7753a7f**; tick stays gated on the owner-approved promote.
- [x] L5 · Access rules (plan item A7, owner approved the design direction, Life OS D-20261112-01):
      scoped policies on the custom-session model, rehearsed on a disposable copy, rollback script.
      Applying on production is owner-only after Claude reviews the SQL — and ONLY AFTER the
      promote staging→main is live (D-057 run 21 order): 004's policies key on the
      x-momentum-session header, which today's prod client does not send yet; applying 004
      first would lock out every current prod user. Order: promote → 004.
      DONE 2026-11-18 run 15: PR #23 merged (bbcc1f7) — 004 scoped policies (D-018 design:
      x-momentum-session header -> app_current_user_id(), SECURITY DEFINER helpers, TRUNCATE
      revoked, magic_links anon-zero, sessions SELECT-only) + ON DELETE CASCADE on the four
      child FKs of tasks (rehearsal-proven necessity) + client per-request session header
      (supabaseFetch.ts) + task_id-keyed deletes + in-memory dedup for cross-user notifications.
      Rehearsal 52/52 PASS on disposable postgres:15 (kanban/RUNS/rehearsal-004.txt); gates green;
      staging preview redeployed pinned-env, full smoke 12/12. KNOWN IMPACT for owner decision:
      Realtime postgres_changes delivery stops under header-scoped policies (app stays usable via
      optimistic updates + refetch-on-focus); prod apply = owner-only, separate go; post-apply
      live PostgREST header probe listed in the run report rollout steps.
- [x] L6 · Type errors to zero and the tsc gate back on (A1; the 2026-11-15 enforce-by date moves
      behind L1–L2 by owner decision).
      DONE 2026-11-26 run 32: PR #42 merged (squash decc52b) — `npx tsc -b` 97 → 0 errors:
      81 unused-symbol errors removed via line-anchored scripted passes (dead imports/locals/
      params/class members; each pass re-verified by the compiler), 14 real type errors fixed
      (ResourceNotFound typed config fallback, button Slot/motion cast, sonner SwipeDirection
      'up'→'top', FriendsRepository ctor arity, projects.ts UserRow map typing, logger MODE
      narrowing, taskStatusValidation spread reorder, taskCreationUtils signatures + caller,
      useSmartScroll listener-options cast, vite.config UserConfig/PluginOption casts),
      tsconfig.app.json skipLibCheck=true (2 vendored .d.ts bugs: supabase-js, recharts;
      reviewer IMPORTANT: blanket opt-out — revisit when the deps are bumped), pr-gate tsc
      step re-armed as a PLAIN ENFORCING gate (ratchet 97 retired). Gates: tsc 0, vitest
      210/210, build 0, reviewer glm-5.3 MERGE (1 IMPORTANT → follow-up fix commit a41fa81
      dropped the dead allUsers param + caller mapping; 6 MINORs recorded in the run report),
      CI gate pass on the PR. Staging redeployed pinned-env (deployment 1dc82cba) + FULL
      SMOKE 12/12 PASS. The L0 follow-up note (same opacity-initial pattern on post-sign-in
      screens) now has no tsc excuse — it needs a design-gate pass, not a gate waiver.
- [x] D-050+D-052 · CI security workflow + pinned-env deploy script + tsc ratchet
      (Life OS worker requests D-20261117-09 / D-20261118-07; deferred since runs 7-15).
      DONE 2026-11-18 run 16: PR #24 merged (3bc4669) — .github/workflows/security.yml
      (gitleaks BLOCKING full-history + npm audit high REPORT-ONLY, weekly + manual),
      scripts/deploy-pages-preview.sh (pins url/key/OneSignal id from the live deployed
      bundle — never repo .env — strict bundle gate + secret sweep before wrangler
      --branch staging, full smoke after, refuses main/dirty trees, OneSignal-pin drift
      guard), pr-gate tsc re-armed as a ratchet (fails only above baseline 97 on
      tsc -b; live gate printed 97=97 on the PR). Red proof: PR #25, gitleaks FAILED
      in 6s on an injected fake secret, closed+deleted. Verification: tsc 97=baseline,
      vitest 13/145, build exit 0, bundle secret-grep clean.
- [x] D-054 · Pages control files in the repo (cutover prereq; Life OS worker request
      D-20261119-06, built run 18 per the small-request-first rule).
      DONE 2026-11-19 run 18: PR #27 merged (squash 217930e) — public/_headers (hardened CSP:
      no unsafe-eval [F7], no n8n host [F14]) copied by vite into EVERY build (deploy-invariant);
      pages-config.mjs verifies the copy instead of generating; NO public/_redirects (Netlify
      file-over-toml precedence would shadow the 4 /api rules in Netlify prod; Pages SPA-falls
      back natively — live /privacy 200) and NO wrangler.toml (CF: file with
      pages_build_output_dir becomes config source of truth; next deploy would drop the
      owner-set 10 env vars incl 4 secrets + the AI binding) — both guarded by
      tests/functions/pagesControlFiles.test.ts. FIXED live bug: staging preview served NO
      security headers before this (plain vite build + wrangler ships no control files).
      Gates: tsc 97=97, vitest 152/152, reviewer MERGE 0C/0I. Deploy: pinned-env script,
      smoke 12/12, all 6 headers verified live via curl.
- [ ] L7 · Remaining CI workflows: semgrep, pr-agent (A2–A4; security.yml landed in
      run 16, tsc ratchet live).
      UPDATE 2026-11-27 run 33: semgrep slice DONE — PR #43 merged (squash 95cf6a5,
      reviewer fixes e162f7c): .semgrep/momentum-rules.yml (8 rules over the 6 standing
      bug classes F1/F2/F19/F22; fixture matrix 10/10 fire, 0 clean hits; repo scan 0
      findings; CI parity proven 7→8 rules on 252 files, 0 findings) + semgrep.yml
      advisory workflow (version-pinned semgrep/semgrep:1.187.0, ENFORCE-BY 2026-12-11
      in-file, default+48h-veto on the board; engine errors fail loudly). BONUS REAL
      FIX: the new gate found generateAIProject.ts reading VITE_N8N_SECRET client-side
      (F2 latent — verified absent from served prod chunks); now behind
      import.meta.env.DEV so prod builds dead-code-eliminate it. Staging redeployed
      (smoke 12/12), Pages prod smoke 12/12. UPDATE 2026-12-07 run 52: PR #55 merged (7d0fba3) — semgrep is now ENFORCING
 (--error, no continue-on-error; red-proof tests shipped in the PR), plus the
 D-112/D-113 auth fixes (handle-lookup escape, signup guard, smoke 401/403).
 REMAINS: pr-agent — needs an owner key (CodiumAI/Qodo), see OWNER-QUEUE.
- [ ] L8 · Off-site backup to the shared Oracle bucket — UPLOAD HALF DONE outside the factory
      (D-090, 2026-11-29: ~/momentum-supabase/ops/offsite-backup.sh + nightly timer, upload +
      checksum proven, scratch-DB restore drill passed; D-084 superseded — factory must NOT build
      an upload script). REMAINS for the factory: a download-from-bucket restore drill (needs a
      one-day READ link from the owner, queued in OWNER-QUEUE).
- [x] L9 · Monitoring drill: injected failure reaches Telegram; external uptime probe (A10).
      UPDATE 2026-12-05 run 49: BUILT as PR #57 (OPEN per merge-hold D-107 — merges nothing):
      scripts/uptime-probe.py (GitHub Actions every 2 h + drill dispatch; reuses release-smoke
      legs; heartbeat-age check; episode-issue alert path) + scripts/heartbeat.sh stamped by
      every live watchdog run (first beat 3af40b3 on staging) + watchdog steps 0/2d (stale
      heartbeat + open episode issue → ⚠️ output → Telegram). DRILL PROVEN: probe opened issue
      #56 live, dedupe + bump + recovery verified; reviewer glm-5.3 DNM findings (2 CRITICAL)
      fixed pre-push, CI green (gate/gitleaks/npm-audit/semgrep PASS).
      UPDATE 2026-12-07 run 52: MERGED — PR #57 squash 67858d9 (conflict vs staging
      resolved in the lane worktree, docs file staging-wins; CI green on the merged head).
      Also fixed in run 52: the #57 squash had
      REGRESSED the heartbeat stamp on staging (brought back the 12-05 beat, overwriting
      the 12-07 beats); re-stamped 17:55Z (57c7182) — watch beats resume (KC-10).
      UPDATE 2026-12-17 run 71: promote carried the workflow to main (schedule fires);
      first green run closed drill issue #56 (14:58:45Z) — KC-9 CLOSED ok.
      DONE 2026-12-17 run 72 (LAST REMAINDER): the post-promote "PROBE_FULL_PROD=1" leg
      is CLOSED by REMOVAL — PR #73 merged (squash 3cad517): the stale PRE_PROMOTE
      suppression in scripts/uptime-probe.py (which muted production's export/premium
      legs on FAIL) is deleted; production now pages on EVERY failed leg. Promote
      proven live (2026-12-17 20:25Z main-run probe: 401 JSON on both prod legs PASS);
      modified script probed 21/21 green from the VPS; 4 content-pin tests (red-proven
      on BOTH mute classes: conditional continue + guarded append); reviewer
      glm-5.3-flash MERGE-WITH-FIXES, the 1 IMPORTANT fixed pre-merge (812c54e).
      NOTE: the muted version still runs in CI until the NEXT promote carries 3cad517
      to main — dormant only (prod legs currently pass); no cron/action change needed.
      L9 IS COMPLETE: probe live 2-hourly from main, alert path drill-proven (#56),
      heartbeat watch live, prod legs page unconditionally.
- [ ] L10 · Core-loop browser proof on staging then production, EN + AR (A11).
      UPDATE 2026-12-06 run 51: STAGING HALF PROVEN — the acceptance suite (plan F11: "the
      acceptance suite IS this proof's engine") ran the core loop green on staging twice on
      2026-12-06 (run 50): both engines 8/8 incl. the AR dir=rtl step, cleanup ZERO,
      aiProof workers-ai PASS, deploy freshness enforced b064d61
      (kanban/ACCEPTANCE.json; kanban/RUNS/20261206T1731Z-run50-evidence/). PRODUCTION HALF
      cannot pass until the owner promotes: production still serves the 2026-11-22 bundle
      (a639872) whose core loop cannot create a due-today task. No tick yet (same precedent
      as L0: staging done, tick gated on promote + owner's production check).

- [x] L11 · Launch-readiness report against C1–C6 (the hosting switch itself moved to L4b); retire
      Netlify after the owner's separate yes.
      DONE 2026-12-09 run 57: kanban/RUNS/20261209T2230Z-run57-launch-readiness.md — every
      claim re-verified live this run (full smoke 45/45, ACCEPTANCE.json 901e490, backups +
      offsite logs, CI runs, issue #56). Verdict: C1/C4/C5 GREEN, C2 GREEN-on-staging
      (promote-gated for production), C3/C6 RED (pure owner/lawyer actions, zero factory
      work left). Score moved from 1G/2Y/2R (2026-11-23) to 3G/1Y/2R. The report is the
      owner's soft-launch input; it decides nothing.

- [ ] L12 · ADDED run 48 (D-112, D-20261205-06): unbuilt worker-request backlog, oldest first,
      (L4d UPDATE 2026-12-30 run 97: promote-card id corrected — that card is DONE
      (2026-12-17, PR #71); the open promote card is **D-20261222-05** (default Not yet, RC
      5699cd6).) Build AFTER the merge hold lifts (merge hold EXPIRED 2026-12-06 — no card gate
      applies today; historical refs to D-20261203-07 in this and older rows are that DONE
      card, run 97/D-154) or
      2026-12-06 — hold EXPIRED 2026-12-06, post-hold batch merged in run 52): D-20261203-10
      (email lock-down D-20261203-09's deploy leg — the run-48 PR carries the smoke-side fix),
      D-20261202-18, D-20261202-09, D-20261202-06. D-108 part 2
      (legal facts + landing claims PR) also rides here.
      UPDATE 2026-12-08 run 54: **D-108 part 2 DONE** — PR #60 merged (squash 11ad25c):
      legalContent.ts EN+AR corrected to verified facts (Sentry reporting "currently switched
      off" — bundle-verified zero DSN in prod+staging; export path + 2-week backup retention
      disclosed; n8n removed from processors; AI-training claim scoped), landingCopy.ts EN+AR
      "One link" claim → real add-by-handle/email flow, sentry beforeSend scrubEvent strips
      token/handoff_token everywhere (incl. query_string + hash-only, per reviewer glm-5.3
      MERGE-WITH-FIXES fixes). tsc 0 / vitest 327/327 / build 0, CI green, staging deployed,
      full smoke 45/45, live bundle greps clean.
      UPDATE 2026-12-08 run 54 (re-audit): **D-20261202-18 MOSTLY DONE by PR #59 (run 53)** —
      convert-to-habit edit gating (TaskCard canModify = owner/manager) and the monthly toast
      (D-081) already shipped. REMAINS: leave-project success-without-change
      (useProjects.ts:351-409 — removeParticipant lacks .select()/row check; D-100 item 1)
      + duplicate-guard re-disposition. D-20261203-10 stays owner-card-gated (D-20261203-08).
      UPDATE 2026-12-08 run 55: **REMAINDER DONE** — PR #61 merged (squash e832f0f):
      removeParticipant row-checked ({ count: 'exact' } + .is('removed_at', null), throws on
      0 rows), removal-first order in useLeaveProject AND handleRemoveParticipant (statuses
      deleted only after the leave succeeds), reviewer glm-5.3 MERGE-WITH-FIXES (F1
      re-leave hole) fixed pre-merge (7124af4). Tests 334/334 (7 new), tsc 0, build 0,
      CI green, staging deployed, full smoke 45/45. Duplicate-guard disposition = KEEP
      (in-memory guard covers cross-user sends under scoped RLS; DB pre-read still dedups
      self-addressed notifications) — recorded in the run report. KC-12 opened for the
      004-self-leave-policy check. The brief's browser-proof leg (member leaves + gone
      after reload) rides the next acceptance run.
      UPDATE 2026-12-12 run 62: **PR #64 MERGED** (squash 927eef3) — createMany() carries the
      same in-session 10s dedup guard as create() (run-55 KEEP mechanism completed on the bulk
      path). Gates re-verified (tsc 0, vitest 343/343, build 0), CI green, staging deployed
      pinned-env, full smoke 45/45, spaced acceptance ×2 green (engines 8/8 ×2, cleanup ZERO,
      aiProof PASS), RC RE-STAMPED on 927eef3 (smoke.source=stamp). KC-15 closed ok. Promote
      card answerable for 927eef3 (id corrected run 97/D-154: open card = D-20261222-05).
      UPDATE 2026-12-12 run 63: **SEMGREP TEST FLAKE FIXED** (PR #65, squash 7b31d65,
      review-fix commit d126155) — semgrepRedProof now scans the fixture tree ONCE in
      beforeAll (6 subprocesses → 2; 16.3s → 4.9s) with explicit 180s timeouts on the hook
      and the clean-scan test (reviewer glm-5.3 IMPORTANTs). TEST-ONLY: zero app-code
      commits after the certified RC head 927eef3 → RC stays valid, no re-stamp, no
      redeploy. Full smoke 45/45.
      UPDATE 2026-12-14 run 65: **D-20261202-06 CORE DONE** (PR #67, squash 89948dc) —
      D-098 route-level code splitting (entry 568→304 kB, 7 lazy route chunks behind one
      Suspense boundary with a quiet blank-height fallback, /test/toasts DEV-only) + the
      ENFORCING pr-gate JS size budget (scripts/check-bundle-size.mjs; entry 320k/shell
      120k/detail 90k budgets + 1600k total ceiling; 5 red-proof tests). Reviewer glm-5.3
      MERGE (0C/0I/2 MINOR follow-ups). Gates tsc 0 / vitest 353/353 / build 0, CI green,
      staging deployed pinned-env (2f16fdde, deploy smoke 12/12), Lighthouse mobile perf
      67→69 on the deployed preview (90 target D-20261116-14 still open — remaining weight
      is the vendor chain + LCP image; not part of D-098's split mandate). Row housekeeping
      verified: kanban/GATE.md exists, run 40/41 report files exist. run41-evidence residue
      CLOSED run 66: the files were already git-tracked (9 files in
      kanban/RUNS/20261201T2231Z-run41-evidence/, git ls-files confirms) — nothing untracked.
      RC re-stamp on 89948dc DONE run 66 (redeploy + spaced acceptance ×2 + RC on 917a3c6).
      UPDATE 2026-12-15 run 67: **D-105 steps 1+3 DONE** (PR #68, squash b3a01d8, reviewer
      glm-5.3 MERGE + 1 IMPORTANT fixed pre-merge) — send-email locked to the service key
      (fail-closed, generic 403, checked before body read) + per-address magic-link cooldown
      (3 live links, ≥10 min floor, neutral on login paths, 429+Retry-After on signup,
      post-insert TOCTOU self-heal; hard DB guarantee = owner-gated follow-up). Companion:
      profile momentum-smoke.py send-email leg accepts 400/401/403 (CI runner already did).
      Gates tsc 0 / vitest 367/367 / build 0, CI green, full smoke 45/45 post-merge. NO
      deploy (D-105 rule): the changes go live only with the functions-container deploy =
      owner card D-20261203-08 (which already carries D-102 + the smoke flip). The row's
      factory work is COMPLETE; the remaining leg is the owner deploy card only.
      D-20261202-18/D-20261202-09 remainders are closed per earlier updates; D-20261202-06
      follow-ups (Lighthouse-90) noted above.
      UPDATE 2026-12-31 run 100 (git-branch hygiene, freeze-safe — no src/): 64 stale lane/*
      REMOTE branches deleted (each verified to carry a MERGED PR via gh pr list --state
      merged, 0 open PRs — squash-merge means content already lives on staging); 14 more were
      already auto-deleted by GitHub; remote lane count now 0. 20 stale LOCAL lane branches
      deleted. ~/worktrees/momentum/run22-acceptance residue is root-owned docker-run
      artifacts outside git — rm denied without sudo, left in place (harmless orphans).
      lane/run98-pii worktree + branch KEPT PARKED per D-157 until the promote answer.

## Growth lane (owner 2026-11-16; build AFTER L5 access rules, except G1 which may ride any run)

- [x] G1 · Sign-in logo without the square background. DONE 2026-11-25 run 30: PR #39 merged
      (squash 28675be) — AuthLogo tile anatomy removed entirely (glow blob, 3D shadow, sheen,
      rounded plate; anti-slop owner rule); transparent assets mechanically derived from the
      brand icon (scripts/derive-transparent-logo.py color-keys the plate — no redraw); dark
      variant recolors the near-black wordmark/outlines light for the dark auth screen
      (hsl(215 28% 12%)); theme swap via tailwind class strategy; both marks alt=""+aria-hidden
      (the adjacent <h1>Momentum</h1> names the screen — reviewer MINOR fixed pre-merge).
      Gates: vitest 210/210 (4 new incl. byte-hash pin dark≠light), tsc 97=baseline, build 0.
      Real-browser proof on the deployed preview (deploy d73bdf1b, head d1b5633): light/dark/
      forced-rtl phone screenshots — NO tile, wordmark readable in both themes, old plate asset
      0 hits, layout intact (kanban/RUNS/20261125T2231Z-run30-evidence/g1-*.png). Installed-app
      icons unchanged per D-046. Owner review at the next promote.
- [x] G2 · Public landing page for signed-out visitors (no data queries, EN + AR). DONE run 41
      (2026-12-01, PR #50): / route for signed-out, EN+AR, all copy in one file (landingCopy.ts),
      no data queries, sitemap.xml, real og image, Lighthouse mobile measured; reviewer fixes
      landed (AR labels, landing.test.tsx, robots.txt Sitemap). Ticked run 56 (was shipped but
      never ticked). · run 41 evidence in kanban/RUNS/20261201T2231Z-run41*.md
- [x] G3 · Plans and paywall without payment code: limits from one config, usage meter, upgrade
      screen that records interest. Numbers come from the owner's pricing card; never invent them.
      DONE run 35 (2026-11-28): PR #45 (squash f70d89b) — planLimits.ts single config
      (free 3+20/mo, premium 100+1000/mo), monthly caps server-side (UTC month sum),
      premium -1 bypass retired, meter chip reads real limit, Premium.tsx records interest
      via /api/premium-interest (005 owner-applied), copy monthly EN+AR. Gates 242/242,
      staging deploy 1345d481, smoke 12/12, live 401/400 probes.
Specs: the matching DECISIONS.md rows dated 2026-11-16. Order overall: L4b → L4c → L4d → L5 → G2 → G3,
then L6 onward. Reason: access rules (L5) must be in place before the product is advertised or sold.

## Waiting on the owner (do not build around these; remind once per report)

- old cloud data: copy or start
  fresh (Life OS D-20261113-34) · staging database project (A6) · Oracle bucket link (L8) ·
  lawyer review of privacy and terms (C6).

## BACKLOG (later features, do not build without an owner go)

- [ ] Member requests a task, a manager approves (owner ruling 2026-12-16: the replacement for
      "members add tasks" — a request flow, NOT plain add; D-117 brief explicitly out of scope
      for the 2026-12-16 release; recorded run 69, PR #69).
