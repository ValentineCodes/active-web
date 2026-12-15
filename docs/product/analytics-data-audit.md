# Personal Analytics — data audit (v1)

Maps each PWA Analytics metric to authoritative sources. Period bounds are **inclusive start, exclusive end** (`created_at >= start AND created_at < end`), UTC, unless noted.

## Financial

| UI label | Source | Rule |
|----------|--------|------|
| Total earned | `payment_locks` + `wallet_transactions` | Completed requests as provider: sum `provider_amount` by `requests.completed_at` in period; plus non-request `payout` rows by `created_at`. |
| Total spent | `payment_locks` + `wallet_transactions` | Completed requests as requester: sum lock `total` (or `offered_amount` kobo fallback) by `completed_at`; plus non-request escrow rows by `created_at`. |
| Refunds (footnote) | `wallet_transactions` | `type = 'refund'`, `status = 'completed'`, sum in period. Not included in earned/spent. |
| Total withdrawn | `wallet_withdrawals` | `status = 'completed'`, sum `amount_kobo` where `coalesce(completed_at, updated_at)` in period. |
| Pending payouts | `wallet_withdrawals` | **Point-in-time:** `status IN ('pending','processing')`, sum `amount_kobo`. Not `my_wallet.pending` (requester escrow). |
| Available balance | `my_wallet` view | Current `available` major units; not period-scoped. |

## Marketplace

| UI label | Source | Rule |
|----------|--------|------|
| Requests created | `requests` | `requester_id = caller`, `created_at` in period. |
| Requests fulfilled | `requests` | `requester_id = caller`, `status = 'completed'`, `completed_at` in period. |
| Responses submitted | `request_responses` | `responder_id = caller`, `created_at` in period. |
| Responses accepted | `requests` ⋈ `request_responses` | `accepted_response_id = request_responses.id`, `responder_id = caller`, `requests.accepted_at` in period. |
| Projects joined | `project_assignments` | `worker_id = caller`, `created_at` in period. |
| Projects completed | `project_assignments` | `worker_id = caller`, `status = 'completed'`, `completed_at` in period. |
| Engagements completed | `requests` + `project_assignments` | Completed requests where caller is requester or accepted responder (`completed_at` in period) plus completed assignments as worker. |
| Engagements unsuccessful | Same tables | Accepted request engagements ending in `cancelled`, `disputed`, or `no_show` (`coalesce(cancelled_at, updated_at)` in period); assignments `cancelled` (`cancelled_at` in period). |
| Completion rate | Derived | `completed / (completed + unsuccessful)` when denominator ≥ 3; else omit %. |

## Crown

| UI label | Source | Rule |
|----------|--------|------|
| Tier / points / shield | `get_my_reputation()` | Point-in-time. |
| History in period | `reputation_ledger` via `list_my_reputation_history` | `created_at` in period. |

## Reconciliation scenario

See `supabase/tests/personal_analytics.test.sql`: deposit → escrow_lock → payout → withdrawal completed; RPC totals must match ledger sums.

## Gist

Reserved for a future release; no v1 metrics.