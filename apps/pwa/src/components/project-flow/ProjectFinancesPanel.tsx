'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  commitmentStatusLabel,
  fundingDecisionBadge,
  koboToMajor,
} from '@/features/projects/project-funding';
import { useProjectFinances, type ProjectPerson } from '@/features/projects/project-funding-api';
import { ProjectPersonProfileSheet } from '@/components/project-flow/ProjectPersonProfileSheet';
import { useUserId } from '@/features/auth/use-user-id';
import { formatMoney, formatWhenHome } from '@/lib/format';

function money(kobo: number) {
  return formatMoney(koboToMajor(kobo), MARKET.currency);
}

export function ProjectFinancesPanel({ projectId }: { projectId: string }) {
  const finances = useProjectFinances(projectId);
  const viewerId = useUserId();
  const [person, setPerson] = useState<ProjectPerson | null>(null);

  if (finances.isPending) {
    return <SkeletonBlock className="h-40 w-full rounded-2xl" />;
  }
  if (finances.isError) {
    return <InlineError error={finances.error} onRetry={() => void finances.refetch()} />;
  }

  const data = finances.data;
  const totals: [string, number][] = [
    ['Budget', data.budget_kobo],
    ['Total contributed', data.contributed_kobo],
    ['Reserved in open funding', data.reserved_kobo],
    ['Secured for workers', data.secured_kobo],
    ['Paid to workers', data.paid_out_kobo],
    ...(data.fees_kobo > 0 ? ([['Service fees', data.fees_kobo]] as [string, number][]) : []),
    ['Refunded on removals', data.refunded_kobo],
  ];

  return (
    <div className="flex flex-col gap-4">
      <ul className="shadow-card flex flex-col divide-y divide-hairline rounded-2xl border border-hairline bg-elevated px-4">
        {totals.map(([label, value]) => (
          <li key={label} className="flex items-center justify-between gap-3 py-3 text-sm">
            <span className="text-muted">{label}</span>
            <span className="font-semibold text-ink">{money(value)}</span>
          </li>
        ))}
      </ul>

      {data.obligations.length === 0 ? (
        <EmptyState
          icon="wallet-outline"
          title="No payments yet"
          message="Worker fees and removal settlements appear here."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {data.obligations.map((item) => {
            const badge = fundingDecisionBadge(item.status);
            return (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-2xl border border-hairline bg-elevated p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {item.kind === 'removal' ? 'Removal of ' : 'Fee for '}
                      {item.subject?.name ?? 'someone'}
                    </p>
                    <p className="text-sm text-muted">{money(item.amount_kobo)}</p>
                  </div>
                  <Badge
                    label={item.assignment_status === 'completed' ? 'Paid' : badge.label}
                    tone={item.assignment_status === 'completed' ? 'brand' : badge.tone}
                  />
                </div>
                {item.contributions.length > 0 ? (
                  <ul className="flex flex-col gap-1 border-t border-hairline pt-2">
                    {item.contributions.map((row) => (
                      <li key={row.id} className="flex justify-between gap-3 text-sm">
                        <button
                          type="button"
                          aria-label={`View ${row.name}'s profile`}
                          className="min-w-0 truncate text-left text-ink active:opacity-80"
                          onClick={() => setPerson(row)}
                        >
                          {row.user_id === viewerId ? 'You' : row.name}
                        </button>
                        <span className="shrink-0 text-muted">
                          {money(row.amount_kobo)} · {commitmentStatusLabel(row.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {data.transactions.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-ink">Transaction history</p>
          <ul className="flex flex-col divide-y divide-hairline rounded-2xl border border-hairline bg-elevated px-4">
            {data.transactions.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block text-ink">{row.description ?? 'Transaction'}</span>
                  <span className="block text-xs text-muted">
                    {row.name} · {formatWhenHome(row.created_at)}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-ink">{money(row.amount_kobo)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ProjectPersonProfileSheet person={person} onClose={() => setPerson(null)} />
    </div>
  );
}
