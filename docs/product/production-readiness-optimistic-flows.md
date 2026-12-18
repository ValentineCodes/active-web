# Production readiness — optimistic flows and scaling

Hardening plan for production traffic: **client optimistic mutations**, **Realtime**, and **marketplace feed / chat scale**.

---

## Context

**Shipped:**

- Gist reactions: one per user (`20271216230000`), optimistic UI, durable queue for text sends + emoji reactions (§8.2).
- Scaling (code): filtered reaction Realtime, list reaction aggregates, batch hydrate RPC, `browse_home_feed`, reaction rate limit, pooler URL documented (§8.1, §8.3, §8.4).

**Still open (code):** attachment mutation queue (§8.2.6), mobile durable queue parity (§8.2.7).

**Infra (you run):** hosted migration push, Supabase plan/compute, read replicas, CDN when thresholds hit.

---

## Approach — layer it end to end

### 1. Network layer

Durable queue for text + emoji reactions (`conversation-mutation-queue-*`, `conversation-api.ts`). Attachments not queued yet.

### 2. UI layer

Rollback/toast + retry banner for queued mutations.

### 3. Realtime layer

Socket resync via `syncConversationAfterGap`. Reaction events: **`conversation_id=eq.<id>`** filter; cache patch via `groupChatMessageReactionsAfterServerEmojiRow` (no per-event full message hydrate).

### 4. Data layer

Server UPSERT for reactions; queue dedupes with `gistEmojiReactionQueueIntentSatisfied`.

---

## 8. Implementation checklist

### 8.1 Realtime and reads (reactions)

| # | Work | Status | Tag |
|---|------|--------|-----|
| 8.1.1 | Realtime filter on `gist_group_message_emoji_reactions` | **Done** | code |
| 8.1.2 | Aggregate reactions in `list_request_messages` gist page | **Done** | code |
| 8.1.3 | `get_request_messages_for_viewer` + client batch hydrate | **Done** | code |
| 8.1.4 | Rate limit on `set_gist_group_message_emoji_reaction` | **Done** | code |
| 8.1.5 | Migration `20271216230000` + `20271217230000` on hosted | Open | infra |

### 8.2 Durable mutation queue

| # | Work | Status |
|---|------|--------|
| 8.2.1–8.2.5 | Text + reaction queue, flush, retry UI | **Done** |
| 8.2.6 | Attachment queue | Open |
| 8.2.7 | Mobile queue parity | Open |

### 8.3 Home browse feed

| # | Work | Status |
|---|------|--------|
| 8.3.1 | `browse_home_feed` RPC | **Done** |
| 8.3.2 | PWA `useHomeBrowseFeed` → single RPC | **Done** |
| 8.3.3 | Unified pagination (no gist skip) | **Done** |
| 8.3.4 | Indexes (existing `created_at` / geo) | **Done** (no new migration required) |

### 8.4 Operations

| # | Work | Status |
|---|------|--------|
| 8.4.1 | `SUPABASE_DB_URL` pooler documented | **Done** |
| 8.4.2 | Compute upgrade when saturated | Open | infra |

### 8.5 Deferred (Appendix A)

| Item | Groundwork | Status |
|------|------------|--------|
| Fan-out timeline | — | Deferred |
| Read replicas | — | Infra only |
| CDN | — | Infra only |
| Chat virtualization | `CONVERSATION_MESSAGE_VIRTUALIZATION_THRESHOLD` + cursor pagination on feed | Deferred UI |

---

## Appendix A — Scaling reference

**Feed:** `browse_home_feed` — cursor `(distance_m?, posted_at, kind, entity_id)`; domain tables unchanged.

**Reactions:** `conversation_id` on `gist_group_message_emoji_reactions` for Realtime filter.

**Metrics:** events per conversation channel; one feed RPC per page; batch hydrates for non-reaction message updates.

---

## Related docs

- `docs/product/ACTIVE_IMPLEMENTATION_ROADMAP.md`
- `apps/pwa/docs/production-manual-tests.md`
- `docs/operations/production-scheduling.md`