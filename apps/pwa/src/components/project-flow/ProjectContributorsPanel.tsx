'use client';

import { useState } from 'react';

import { ProjectConfirmSheet } from '@/components/project-flow/ProjectConfirmSheet';
import { ProjectPersonProfileSheet } from '@/components/project-flow/ProjectPersonProfileSheet';
import { ProjectRemoveContributorSheet } from '@/components/project-flow/ProjectRemoveContributorSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import { commitmentStatusLabel, koboToMajor } from '@/features/projects/project-funding';
import {
  useProjectContributors,
  useUnblockContributor,
  type ProjectContributor,
} from '@/features/projects/project-funding-api';
import { formatMoney, formatWhenHome } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

function money(kobo: number) {
  return formatMoney(koboToMajor(kobo), MARKET.currency);
}

const STATUS_BADGE = {
  active: { label: 'Active', tone: 'active' },
  blocked: { label: 'Blocked', tone: 'danger' },
  removed: { label: 'Removed', tone: 'neutral' },
  invited: { label: 'Invited', tone: 'info' },
  pending: { label: 'Reserving', tone: 'warning' },
} as const;

function DetailSection({ title, rows }: { title: string; rows: [string, string][] }) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">{title}</p>
      <ul className="flex flex-col divide-y divide-hairline rounded-2xl bg-surface px-3">
        {rows.map(([label, value], index) => (
          <li key={index} className="flex items-start justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0 text-ink">{label}</span>
            <span className="shrink-0 text-right text-muted">{value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProjectContributorsPanel({
  projectId,
  projectLive,
}: {
  projectId: string;
  projectLive: boolean;
}) {
  const contributors = useProjectContributors(projectId);
  const unblock = useUnblockContributor(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [person, setPerson] = useState<ProjectContributor | null>(null);
  // The details sheet steps aside for a profile, then comes back.
  const [returnToId, setReturnToId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ProjectContributor | null>(null);
  const [unblocking, setUnblocking] = useState<ProjectContributor | null>(null);

  if (contributors.isPending) {
    return <SkeletonBlock className="h-32 w-full rounded-2xl" />;
  }
  if (contributors.isError) {
    return <InlineError error={contributors.error} onRetry={() => void contributors.refetch()} />;
  }
  if (contributors.data.length === 0) {
    return (
      <EmptyState
        icon="people-outline"
        title="No contributors yet"
        message="People who fund a worker on this project appear here."
      />
    );
  }

  const selected = contributors.data.find((row) => row.user_id === selectedId) ?? null;
  const mayRemove =
    selected &&
    projectLive &&
    !selected.is_creator &&
    (selected.status === 'active' ||
      selected.status === 'invited' ||
      selected.status === 'pending');

  return (
    <>
      <ul className="flex flex-col gap-3">
        {contributors.data.map((row) => {
          const badge = STATUS_BADGE[row.status];
          return (
            <li key={row.user_id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(row.user_id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedId(row.user_id);
                  }
                }}
                className="shadow-card flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-hairline bg-elevated p-4 text-left active:opacity-90"
              >
                <button
                  type="button"
                  aria-label={`View ${row.name}'s profile`}
                  className="shrink-0"
                  onClick={(event) => {
                    event.stopPropagation();
                    setPerson(row);
                  }}
                >
                  <Avatar path={row.avatar_path} name={row.name} size="sm" />
                </button>
                <span className="min-w-0 flex-1">
                  <button
                    type="button"
                    className="block max-w-full truncate text-left text-base font-semibold text-ink"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPerson(row);
                    }}
                  >
                    {row.is_creator ? 'You' : row.name}
                  </button>
                  <span className="block text-sm text-muted">
                    {money(row.total_kobo)}
                  </span>
                </span>
                <Badge label={badge.label} tone={badge.tone} />
              </div>
            </li>
          );
        })}
      </ul>

      <VaulSheet
        open={selected !== null}
        onClose={() => setSelectedId(null)}
        tall
        footer={
          mayRemove ? (
            <Button
              label="Remove contributor"
              variant="danger"
              size="lg"
              corner="2xl"
              onClick={() => {
                setRemoving(selected);
                setSelectedId(null);
              }}
            />
          ) : selected?.status === 'blocked' ? (
            <Button
              label="Unblock"
              variant="secondary"
              size="lg"
              corner="2xl"
              onClick={() => {
                setUnblocking(selected);
                setSelectedId(null);
              }}
            />
          ) : null
        }
      >
        {selected ? (
          <div className="flex flex-col gap-5">
            <button
              type="button"
              aria-label={`View ${selected.name}'s profile`}
              className="flex items-center gap-3 text-left active:opacity-80"
              onClick={() => {
                setReturnToId(selected.user_id);
                setSelectedId(null);
                setPerson(selected);
              }}
            >
              <Avatar path={selected.avatar_path} name={selected.name} size="sm" />
              <span className="min-w-0 truncate text-2xl font-bold text-ink">
                {selected.is_creator ? 'You' : selected.name}
              </span>
            </button>
            <DetailSection
              title="Money"
              rows={[
                ['Total contributed', money(selected.total_kobo)],
                ['Secured for workers', money(selected.secured_kobo)],
                ['Reserved (open funding)', money(selected.reserved_kobo)],
                ['Paid to workers', money(selected.paid_kobo)],
                ['Refunded', money(selected.refunded_kobo)],
              ]}
            />
            {selected.joined_at ? (
              <p className="text-sm text-muted">Joined {formatWhenHome(selected.joined_at)}</p>
            ) : null}
            <DetailSection
              title="Workers and removals funded"
              rows={selected.obligations.map((item) => [
                `${item.kind === 'removal' ? 'Removal of ' : ''}${item.label ?? 'Someone'}`,
                `${money(item.amount_kobo)} · ${commitmentStatusLabel(item.status)}`,
              ])}
            />
            <DetailSection
              title="Votes"
              rows={selected.votes.map((item) => [
                `${item.worker ?? 'Worker'} payment`,
                item.vote === true
                  ? 'Yes'
                  : item.vote === false
                    ? 'No'
                    : item.status === 'open'
                      ? 'Waiting'
                      : 'No response',
              ])}
            />
            <DetailSection
              title="Transactions"
              rows={selected.transactions.map((item) => [
                item.description ?? 'Transaction',
                `${money(item.amount_kobo)} · ${formatWhenHome(item.at)}`,
              ])}
            />
            <DetailSection
              title="History"
              rows={selected.history.map((item) => [item.summary, formatWhenHome(item.at)])}
            />
          </div>
        ) : null}
      </VaulSheet>

      <ProjectPersonProfileSheet
        person={person}
        onClose={() => {
          setPerson(null);
          setSelectedId(returnToId);
          setReturnToId(null);
        }}
      />

      <ProjectRemoveContributorSheet
        projectId={projectId}
        contributor={removing}
        onClose={() => setRemoving(null)}
      />

      <ProjectConfirmSheet
        open={unblocking !== null}
        title="Unblock"
        confirmLabel="Unblock"
        buttonRow
        pending={unblock.isPending}
        onClose={() => setUnblocking(null)}
        onConfirm={() =>
          unblock.mutate(unblocking!.user_id, {
            onSuccess: () => {
              setUnblocking(null);
              toast.success('Unblocked');
            },
            onError: (error) => toast.error(toUserMessage(error)),
          })
        }
      >
        <p className="text-muted">
          <strong className="font-bold text-ink">{unblocking?.name}</strong> will be able to take part again. Their chat access and
          earlier rights are <strong className="font-bold text-ink">not restored until they rejoin</strong>.
        </p>
      </ProjectConfirmSheet>
    </>
  );
}
