# LAWYER-GAPS.md — what the /privacy and /terms drafts still lack

One page to send to the lawyer together with the live links:
- Privacy: https://social-momentum-8zq.pages.dev/privacy
- Terms: https://social-momentum-8zq.pages.dev/terms

(Production is Cloudflare Pages since 2026-11-22; the old Netlify addresses
remain up as a fallback but are NOT the canonical review links. D-20261217-04.)

The drafts are complete enough to review for STRUCTURE; the items below are the
known gaps. No payment/billing claims exist in the product today (manual-billing
era), so nothing here touches payment code. Source of the drafts:
`src/lib/legal/legalContent.ts` (EN + AR).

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

## Facts to verify at review time (will have moved)

- Which AI path is live (Workers AI REST vs OpenRouter fallback) — the
  processor list must match what actually runs.
- Whether error reporting (Sentry) got switched on since 2026-12-05.
- Canonical URLs: production moved to Cloudflare Pages (promote 2026-11-22,
  main 6b3ab5f) — the drafts' links and any legal-contact addresses must
  carry the pages.dev origin, not Netlify. (Resolved 2026-12-18; see the
  links at the top of this file.)
