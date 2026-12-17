# Production Readiness — Foolproofing Optimistic Flows

Working plan for hardening the app before production traffic. **Documentation only** — not an implementation ticket.

---

## Context

The app is currently built around **optimistic flows** that assume **good network** and **sensible users**. It must become **foolproof**.

---

## Approach — layer it end to end

### 1. Network layer

Give **every mutation** a **durable queue** with **visible retry state**, instead of fire-and-forget.

### 2. UI layer

Every optimistic update needs a **defined failure shape**: **rollback** or a **clear banner** — never a silent stall.

### 3. Realtime layer

**Detect dead sockets** and **resync** rather than trusting the last known state.

### 4. Data layer

Make the **server the source of truth** for **close**, **reopen**, and **read status** so the client cannot drift.

---

## Execution order

Ship as **one vertical slice** on the **riskiest flow first** — **send message with attachments** — then **repeat the pattern** across other flows.

---

## Precursor checklist (polish before / alongside the slice)

Use this as a gate so new hardening does not ship into rough UX:

- **Error and empty states** across new flows: closed chats, failed uploads, offline sends.
- **Accessibility pass**: focus order in bottom sheets; screen reader labels on icon-only buttons.
- **Push notifications** for close and reopen events (currently in-app only).

---

## Related docs

- `docs/product/ACTIVE_IMPLEMENTATION_ROADMAP.md` — phased product roadmap.
- `apps/pwa/docs/production-manual-tests.md` — manual QA patterns.
- `docs/operations/production-scheduling.md` — server-side scheduled jobs (separate from client optimistic flows).