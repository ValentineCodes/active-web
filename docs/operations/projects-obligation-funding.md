# Projects: obligation funding — migration and reset

Migrations, in order:

1. `20280101000000_project_obligation_types.sql` — new enum values.
2. `20280101000100_project_obligation_funding.sql` — drops the pool, weighted voting and milestones; creates obligations, commitments, payment decisions and events.
3. `20280101000200_project_obligation_reads.sql` — read RPCs, admin RPCs, grants.

They are **not reversible** and are not backward compatible. Take a database backup first.

## Development

```bash
supabase db reset
```

This wipes the local database.

## Production

The migration does **not** convert old project money or work. Before applying it:

1. Stop project writes (maintenance window) and the operational scheduler.
2. Settle every project: pay or cancel in-progress assignments, and return all unspent pool money to its contributors. An assignment left `accepted` or `commenced` has no funding obligation afterwards and cannot be paid by the new code.
3. Check for money still in pools:

   ```sql
   SELECT coalesce((SELECT sum(amount_kobo - refunded_kobo) FROM public.project_contributions), 0)
        - coalesce((SELECT sum(total_kobo) FROM public.project_assignment_payments), 0) AS held_kobo;
   ```

4. Apply the migrations. The second one aborts while `held_kobo` is above zero.
5. Deploy the `operational-scheduler` Edge Function, then the web app and the admin dashboard together.
6. Restart the scheduler (see `production-scheduling.md`).

### Discarding project data instead

Only for data with no real money in it:

```sql
SET durime.allow_project_data_reset = 'on';
```

Set it in the same session that applies the migration. It skips the check above. **The pool records are dropped and nothing is credited back to any wallet.**

Projects that were not `live` become `closed`.

## Integrity check

Each person's locked balance must cover their unpaid project commitments. This returns no rows when it does:

```sql
SELECT c.user_id, sum(c.amount_kobo) AS project_kobo, w.locked_balance
FROM public.project_commitments c
JOIN public.wallets w ON w.user_id = c.user_id
WHERE c.status IN ('reserved', 'secured')
GROUP BY c.user_id, w.locked_balance
HAVING sum(c.amount_kobo) > w.locked_balance;
```

## Mobile

`apps/mobile` still calls the removed functions. Its project screens fail against the new schema until it is updated.
