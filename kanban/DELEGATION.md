# Momentum Delegation register (Andon Rule 1, D-110 / D-20261122-03)

Rule text: `~/projects/life-os/decisions/2026-11-22-factory-rules-from-andon.md`.

The owner may hand a question-kind back to the factory per product by writing it here
(example: `experience: copy and spacing fixes are yours`). "build" can NEVER be handed over.
Until a kind appears below as handed over, every owner question of that kind goes to the owner.

**The five kinds** (name the kind before writing an OWNER-QUEUE line):

| Kind | Means | Example |
|---|---|---|
| build | what to build, scope, price | "Paywall before or after launch?" |
| experience | what users see and feel | "No-show rule for a paid match?" |
| promise | law, money, outside parties, credentials | "Send the terms to the lawyer?" |
| irreversible | production data, promote to main, deletes | "Apply migration 004 to production?" |
| factory | the loop's own rules, skills, models, schedule | "Raise the turn cap?" |

A question that fits no kind is not an owner question: the factory decides it, writes the
choice and the reason in `kanban/DECISIONS.md`, and continues.

**Fixed owner-only list (never delegated, standing register):**

- Promote-to-main GO (OWNER-ONLY: PR staging→main, never push main)
- Production database actions (migrations, data mutations, restore) — owner-gated
- RLS or auth changes on prod
- Keys / secrets / credentials of any kind (rotation, MailJet, Cloudflare, OneSignal, Qodo)
- Payments / billing provider and code paths · `AI_USAGE_LIMITS` / plan limits
- Domain / DNS / Tunnel · the Netlify → Cloudflare Pages cutover
- Backup deletion · anything on the VPS outside this project's containers/units
- PDPL / legal stances and conclusions
- KoraLink or other profiles' files

**Handed-back kinds:** (none yet — this file is empty of handbacks by design at adoption)
