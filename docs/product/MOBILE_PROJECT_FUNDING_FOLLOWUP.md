# Mobile follow-up: project funding and governance (PWA parity)

PWA shipped the full-budget funding model, contributor vote execute flow, and Refunds tab first. Track mobile parity in a **separate PR** (not blocking the PWA merge).

## Scope

Mirror PWA changes under `apps/mobile/`:

- **Create / edit:** Remove minimum funding target from the wizard; show minimum contribution prefilled at **₦100** (`PROJECT_MIN_CONTRIBUTION_MAJOR` / `MARKET.depositMinMajor`); allow raising only, not lowering below ₦100.
- **Detail funding:** Progress toward **budget only**; drop min-target labels and `target_met` UX.
- **`project-contribute.ts`:** Treat open funding as `['open']` only (drop `target_met`).
- **Decisions:** Call `execute_project_vote_proposal` for Assign / Release; show **passed, not executed** rows; disable assign until `funding_status === 'fully_funded'`.
- **Refunds tab:** `list_project_refund_contributions` + `claim_project_contribution_refund` when funding ended unsuccessfully or the viewer has eligible rows.

## Reference (PWA)

- `apps/pwa/src/config/index.ts` — `PROJECT_MIN_CONTRIBUTION_MAJOR`
- `apps/pwa/src/components/project-flow/ProjectCreateWizard.tsx`
- `apps/pwa/src/components/project-flow/ProjectFundingCard.tsx`
- `apps/pwa/src/components/project-flow/ProjectDecisionsPanel.tsx`
- `apps/pwa/src/features/projects/project-vote-api.ts`
- `apps/pwa/src/components/project-flow/ProjectRefundsPanel.tsx`
- `apps/pwa/src/features/projects/project-refunds-api.ts`

Server behavior is defined in `supabase/migrations/20271220140000_project_full_budget_funding_governance.sql` and product docs §6.4 / §7.x.