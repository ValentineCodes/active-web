# Projects redesign — audit and decisions

## Reused

Wallet ledger, project creation (fields, Premium gate, five-project cap), group chat, assignment submissions and attachments, assignment disputes, ratings, notifications and push, operational scheduler.

## Replaced

| Before | After |
|--------|-------|
| Shared funding pool | Money committed to one obligation: a worker's fee, or a removal settlement |
| Minimum funding target and project-wide failure | Per-obligation funding decision (48h, 3 days, 7 days) |
| Weighted contributor votes | Unanimous vote by that worker's funders; No blocks; silence after 24h is Yes |
| Offer capped by budget | Budget is an estimate only |
| Milestones | One full payment |
| Contributor refunds tab, repost | Removed |
| Creator cancel/delete only | Explicit Close project with listed blockers |

## Money model

`reserved` (funding open) → `secured` (target reached) → `paid`; or `released`, `refunded`, `applied`. Reserved and secured money stays in the funder's locked wallet balance. Every write locks the project row first.

## Product decisions

Confirmed by the owner:

- A failed payment vote needs a new submission.
- The project funding deadline is shown as a target date only.
- A funded worker who is not accepted within 48h has the money released.
- Replacement funders in a removal get a vote on those workers.

Made during implementation (change if wrong):

- A worker cannot fund their own fee, or replace money securing it.
- The creator's Yes is recorded automatically if they funded the worker; ballots are final.
- Removal is blocked while a payment vote is open on an affected worker, or while the person has money on a funded but unaccepted obligation.
- "Total contributed" counts secured and paid money. Reserved money is listed separately.
- The creator cannot pay a full fee directly while a funding decision is open; they can contribute to it.

## Not built — needs a proposal

- **Dispute resolution.** A dispute blocks submission and release and cancels an open payment vote. Nothing resolves it or moves its money.
- **Abandoned assignments.** No automatic release; secured money stays secured.

## Follow-ups

- Mobile parity (`MOBILE_PROJECT_FUNDING_FOLLOWUP.md`).
- Sections 6 and 7 of `ACTIVE_PRODUCT_SPEC_V1.md` describe the old model.
