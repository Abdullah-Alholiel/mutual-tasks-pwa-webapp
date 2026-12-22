# LAWYER-GAPS.md — what the /privacy and /terms drafts still lack

One page to send to the lawyer together with the live links:
- Privacy: https://social-momentum-8zq.pages.dev/privacy
- Terms: https://social-momentum-8zq.pages.dev/terms

(Production is Cloudflare Pages since 2026-11-22; the old Netlify addresses
remain up as a fallback but are NOT the canonical review links. D-20261217-04.)

The drafts are complete enough to review for STRUCTURE; the items below are the
known gaps. No payment/billing claims exist in the product today (manual-billing
era), so nothing here touches payment code. Source of the drafts:
`src/features/pages/legalContent.ts` (EN + AR; path corrected from src/lib/legal/, D-137/D-134, run 81).

## Identity & accountability

1. **Controller legal identity** — no named legal entity, address, or
   contact. "Momentum" is a product name only. The lawyer must decide the
   controller/entity name and the official contact channel (email at minimum).
2. **Governing law & jurisdiction** — absent. Owner is Saudi-based, users are
   worldwide; the drafts name no law and no venue.
3. **Complaints / dispute route** — no process for user complaints, and no
   mention of a supervisory/data-protection authority route (relevant under
   KSA PDPL and GDPR-style regimes).
4. **Age limit** — no minimum age stated (PDPL/GDPR minors' rules differ; a
   13+ or 16+ floor must be chosen and stated).

## Data-protection substance

5. **Legal basis per processing purpose** — the drafts list what is collected
   but not WHY it is lawful (contract necessity for the core loop vs consent
   for email/marketing vs legitimate interest for error reporting).
6. **Data-subject rights & response time** — rights are named in the export
   feature but the drafts don't promise statutory response windows (e.g.
   30 days) or an identity-verification step.
7. **Retention schedule, including backups** — no periods per data class.
   Specifically unresolved: VPS pg_dump backups keep deleted accounts for up
   to 14 days (local) plus the off-site bucket window; the drafts don't say so.
8. **Cross-border transfers & processors list** — the service runs on
   infrastructure in multiple jurisdictions (VPS in Riyadh region, Cloudflare
   edge worldwide, MailJet for email, Workers AI/OpenRouter for AI features).
   No processor list, no transfer mechanism (SCCs/analogues), no AI-provider
   data-sharing disclosure.
9. **Error reporting status** — Sentry wiring exists in the client but is
   NOT switched on today; the drafts must say error reporting is currently
   disabled, and what changes when it is enabled.
10. **Shared-content deletion semantics** — deleting an account does not
    erase content the user shared with friends (it stays, anonymised) —
    the drafts must state this plainly.

## Terms substance

11. **Liability cap & disclaimers** — none drafted (fitness-for-purpose,
    no-warranty, cap amount).
12. **Payment / refund terms** — reserved: premium billing is manual today;
    real terms arrive with the paid tier (P2). Note the placeholder so the
    lawyer doesn't flag it as missing silently.
13. **Landing-page claims** — the marketing copy must not promise more than
    the terms deliver (partner-invite claim removed in the D-108 fix PR;
    upgrade-in-app wording re-checked there too).

## Gaps between the drafts and the shipped product (added 2026-12-19, D-129)

14. **User search by email / production RLS is open until migration 004** —
    the production database still runs the Allow-all policy set
    (`001_full_schema.sql` dynamic policy loop at line 539: every table gets
    `CREATE POLICY … FOR ALL TO anon USING (true) WITH CHECK (true)`). Until 004 v3 + 004x + 004y (rehearsed,
    STAGED ONLY per D-127) are applied on prod, any signed-in user can query
    any row, and the privacy draft's "other users can find you by handle or
    email" understates it: `src/db/users.ts:232` searches
    `email.ilike.%query%` directly. That path is currently dead code (no UI
    consumer; run 56 correction of the record), but the RLS hole — not the
    search box — is what the lawyer must weigh against the draft's access
    description. The scoped-policy fix is rehearsed and awaiting the owner's
    prod apply (runbook: `kanban/RUNS/20261218T0500Z-owner-delegated-evidence/RUNBOOK-004-005-prod-apply.md`).
15. **Projects are public-by-default in the UI** — `ProjectForm.tsx` defaults
    `isPublic = true` (`useState(true)`), so a user who never touches the
    visibility control creates a project every other signed-in user can view
    (`projects_select` visibility on `is_public` until 004's column model).
    The privacy draft describes sharing as friend-driven only and does not
    mention default-public project visibility.
16. **Processor line omits the VPS host** — `legalContent.ts` (now
    `src/features/pages/legalContent.ts`) "Service
    providers (processors)" lists Cloudflare, OpenRouter, Mailjet, OneSignal,
    Sentry, but the database itself runs on our own VPS in Riyadh (the
    "Where your data is stored" section says so; the processor list should
    not contradict it — the VPS operator/host is a processor or sub-processor
    entry the lawyer must classify).
17. **One-link invite claim vs delivery reality** — the landing copy
    (`landingCopy.ts` EN line 74 / AR line 137, "How it works" step 2) tells
    users to "add them by their handle or email" and frames it as one
    invitation step. Sign-in is magic-link only (single sign-in link per
    request; handle-based username sign-in is broken for hyphenated handles —
    D-126 finding). If the lawyer reads the claim as "one link grants access",
    the terms' account-creation and access sections must say what actually
    happens (email delivered per sign-in request, link expires, paste-link
    fallback in the app).

## Facts to verify at review time (will have moved)

- Which AI path is live (Workers AI REST vs OpenRouter fallback) — the
  processor list must match what actually runs.
- Whether error reporting (Sentry) got switched on since 2026-12-05.
- Canonical URLs: production moved to Cloudflare Pages (promote 2026-11-22,
  main 6b3ab5f) — the drafts' links and any legal-contact addresses must
  carry the pages.dev origin, not Netlify. (Resolved 2026-12-18; see the
  links at the top of this file.)
