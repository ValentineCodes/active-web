# Scaling roadmap — toward ~1M users

**Status:** planning document only — not scheduled implementation work.

This roadmap summarizes a backend-and-client scalability assessment for Active’s current architecture (Supabase Postgres + RPC/RLS, Edge Functions, Realtime, PWA). It complements the shipped checklist in [`production-readiness-optimistic-flows.md`](./production-readiness-optimistic-flows.md).

---

## 1. Executive verdict

**Conditional yes:** the architecture can grow toward **~1 million users**, but it is **not plug-and-play** today.

Recent code groundwork helps (unified `browse_home_feed`, reaction Realtime scoping, list aggregates, durable text/emoji send queue, pooler documentation). Reaching high concurrency still requires **infra upgrades**, **remaining client durability (attachments)**, **chat UI scale (virtualization)**, and **operational hardening** (payments, Realtime fan-out, migration deploy on hosted).

---

## 2. Chat list virtualization

### What it is

Render only **viewport-visible** message rows; **recycle** DOM nodes as the user scrolls instead of mounting one element per message for the full thread history.

### Why it matters

`ConversationPage` today maps the loaded message list into the DOM (`visibleRows.map` in `apps/pwa/src/views/ConversationPage.tsx`). Pagination loads older pages (`MESSAGE_PAGE_SIZE = 40` in `conversation-api.ts`), which caps initial fetch size, but **all loaded pages stay mounted** — fine for short threads, increasingly **slow and memory-heavy** past roughly **~200 messages**.

Groundwork exists: `CONVERSATION_MESSAGE_VIRTUALIZATION_THRESHOLD` (200) in `conversation-message-list-scroll.ts` — **virtualization UI is still deferred** (see production-readiness Appendix A).

### What to implement (later)

- Virtualized list (windowed render + stable scroll anchoring when prepending older messages).
- Keep cursor/page fetch for history; only change **render**, not server contract.
- Preserve jump-to-message, pinned bar, and outgoing upload overlay behavior.
- Validate on low-memory devices; align with PWA dependency discipline.

---

## 3. Attachment send queue

### Context

- **Download path:** IndexedDB LRU attachment cache (`conversation-attachment-cache-store.ts`) — local read cache with eviction.
- **Send path:** text and emoji use a **durable mutation queue** (`conversation-mutation-queue-*`, `conversation-api.ts`).
- **Gap:** **outgoing media/files are not queued** the same way (production-readiness §8.2.6).

### Target behavior

1. **Stage locally** when the user sends (blob URLs / IndexedDB staging — extend patterns from `conversation-outgoing-attachment-local-preview.ts` where appropriate).
2. **Upload in the background** via existing begin/complete attachment RPCs without blocking the composer.
3. **Retry on failure** with visible per-attachment state; user can leave the thread and return.
4. **Dedup / idempotency** consistent with text queue (`generateUuidV4` client send IDs).

Mirror durability semantics already used for text and emoji so chat stays reliable under flaky networks at scale.

---

## 4. Backend compute scaling

As active users and write volume grow:

- **Upgrade Supabase compute** (CPU/RAM) when connection latency, CPU saturation, or autovacuum pressure appear.
- **Right-size Edge Functions** for webhook bursts (Paystack, notifications) — separate concurrency concerns from the database.
- **Watch hot RPCs:** `browse_home_feed`, inbox/list conversation RPCs, `list_request_messages` / hydrates, reaction upserts.
- **Index and explain** before adding hardware; compute is not a substitute for slow queries.

Treat compute upgrades as a **recurring ops lever**, not a one-time launch task.

---

## 5. Read replicas

**Goal:** move **read-heavy** traffic off the primary writer.

**Good replica candidates**

- Home browse feed (`browse_home_feed`)
- Message inbox / conversation lists
- Read-only profile and marketplace browse surfaces

**Stay on primary**

- Sends, accepts, wallet movements, reaction writes, anything needing immediate read-your-writes consistency unless explicitly designed otherwise.

Supabase read replicas are **infra configuration** — application routing must use replica-capable connection strings for read pools only.

---

## 6. Connection pooling

At thousands of concurrent clients, **opening a new Postgres session per RPC** will exhaust connections.

**Plan**

- Route server-side and scripted SQL through **Supavisor / pooler** (`SUPABASE_DB_URL` on port **6543** — documented in `.env.example` and `supabase/functions/_shared/supabase-service.ts`).
- Prefer **transaction mode** for short RPC-heavy workloads unless a session feature requires otherwise.
- Ensure Edge Functions and any direct `postgres` clients use the pooler URL in production.

Pooling is **required** for high concurrency; it does not remove the need for query efficiency.

---

## 7. Additional gaps

| Gap | Why it matters |
|-----|----------------|
| **Hosted scaling migration deploy** | Code in `20271217230000_production_readiness_scaling.sql` (and related) must run on production before benefits apply. |
| **Payment / webhook isolation** | Paystack and settlement paths need clear retry, idempotency, and failure isolation so traffic spikes do not stall core chat/feed. |
| **Realtime fan-out** | Filtered reaction channels help; at very high concurrency, monitor events per channel, consider limits, and plan sharding/partitioning patterns for message fan-out (deferred “fan-out timeline” in production-readiness). |
| **Client reconnect discipline** | Realtime reconnect storms under outages need consistent backoff and resync (`syncConversationAfterGap`) so 1M clients do not hammer the socket layer at once. |
| **CDN for static + media** | Attachment and poster delivery should sit behind CDN at scale (infra; deferred in production-readiness). |
| **Mobile queue parity** | PWA durable queue ahead of mobile (§8.2.7) — both clients should match before assuming uniform send reliability. |

---

## 8. Prioritized implementation checklist

Use this order when scaling work is **explicitly scheduled** — not as implicit backlog.

| Priority | Item | Layer | Notes |
|----------|------|--------|--------|
| P0 | Deploy hosted scaling migrations | Infra | Unblocks feed/reaction/read optimizations already in repo |
| P0 | Production pooler URLs everywhere | Infra | DB + functions |
| P1 | Compute sizing + monitoring | Infra | CPU, connections, slow queries |
| P1 | Attachment send queue | PWA | §8.2.6 |
| P1 | Payment/webhook retry + isolation review | Backend | Edge Functions / RPC |
| P2 | Chat list virtualization | PWA | After threshold / metrics justify |
| P2 | Read replica routing for feed + inbox reads | Infra + app | Replica connection split |
| P2 | Realtime metrics + fan-out limits | Ops + backend | Per-channel event rates |
| P3 | CDN for attachments and static assets | Infra | |
| P3 | Mobile durable queue parity | Mobile | §8.2.7 |
| P3 | Fan-out timeline / advanced sharding design | Backend | Deferred appendix work |

---

## Related docs

- [`production-readiness-optimistic-flows.md`](./production-readiness-optimistic-flows.md) — shipped vs open checklist
- [`ACTIVE_IMPLEMENTATION_ROADMAP.md`](./ACTIVE_IMPLEMENTATION_ROADMAP.md)
- [`../operations/production-scheduling.md`](../operations/production-scheduling.md)