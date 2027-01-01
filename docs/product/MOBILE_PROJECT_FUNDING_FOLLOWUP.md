# Mobile follow-up: projects

The database and web app moved to obligation funding (`PROJECTS_REDESIGN_AUDIT.md`). `apps/mobile/` was not changed and its project screens fail against the new schema.

Mirror the web app:

- `apps/pwa/src/features/projects/project-funding-api.ts` — new RPCs.
- `apps/pwa/src/components/project-flow/` — Workers, Contributors, Decisions and Finances sections, Close project.
- `apps/pwa/src/views/ProjectAssignmentDetailPage.tsx` — Accept submission / Request changes.

Remove mobile calls to the dropped pool, contribution, refund, milestone and weighted-vote functions, then regenerate its database types (`pnpm db:types`).
