'use client';

import { commitmentStatusLabel } from '@/features/projects/project-funding';
import { useMyProjectCommitments } from '@/features/projects/project-funding-api';
import Link from '@/components/AppLink';
import { useRouter } from '@/lib/navigation';
import { useMemo } from 'react';

import { FlowScreen } from '@/components/layout/FlowScreen';
import { WalletActivityRow } from '@/components/wallet/WalletActivityRow';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { ActivityCardListSkeleton, WalletHomeSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { WALLET } from '@/config/index';
import { useMyWallet, useWalletActivity, invalidateWalletQueries } from '@/features/wallet/api';
import type { WalletActivityRow as WalletActivityRowType } from '@/features/wallet/activity';
import {
  enrichActivityWithWithdrawals,
  useMyWalletWithdrawals,
} from '@/features/wallet/withdrawals-api';
import { walletActivityHref } from '@/lib/wallet-navigation';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { useQueryClient } from '@tanstack/react-query';

export function WalletPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const wallet = useMyWallet();
  const activity = useWalletActivity();
  const withdrawals = useMyWalletWithdrawals();
  const preview = useMemo(() => {
    if (!wallet.data) return [];
    const base = (activity.data ?? []).slice(0, WALLET.previewActivityCount);
    return enrichActivityWithWithdrawals(base, withdrawals.data ?? []) as WalletActivityRowType[];
  }, [activity.data, wallet.data, withdrawals.data]);

  if (showQuerySkeleton(wallet)) {
    return (
      <FlowScreen title="Wallet" onBack={() => router.back()}>
        <WalletHomeSkeleton />
      </FlowScreen>
    );
  }

  if (wallet.isError || !wallet.data) {
    return (
      <FlowScreen title="Wallet" onBack={() => router.back()}>
        <EmptyState
          icon="notifications-outline"
          title="Wallet unavailable"
          message="Refresh when you are back online."
          action={{
            label: 'Try again',
            onPress: () => void invalidateWalletQueries(queryClient),
          }}
        />
      </FlowScreen>
    );
  }

  const { available, locked, pending, currency } = wallet.data;
  const total = available + locked + pending;
  const hasLockedFunds = locked > 0 || pending > 0;

  return (
    <FlowScreen title="Wallet" onBack={() => router.back()} bodyClassName="space-y-6 !px-4">
      <div className="relative z-10 shrink-0 overflow-hidden rounded-3xl border border-hairline bg-elevated">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(120% 90% at 100% 0%, rgb(var(--token-active) / 0.16) 0%, rgb(var(--token-active) / 0) 60%)',
          }}
          aria-hidden
        />
        <div className="relative flex flex-col gap-2 px-5 pb-4 pt-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Available</p>
          <p className="text-4xl font-bold text-ink">{formatMoney(available, currency)}</p>
        </div>
        <div className="relative"><WalletHairline /></div>
        <div className="relative flex flex-row">
          <div className="flex flex-1 flex-col gap-1 px-5 py-4">
            <p className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-subtle">
              Locked
              {hasLockedFunds ? (
                <IonIcon icon={ionIcons['information-circle-outline']} size={14} color="#8A948C" />
              ) : null}
            </p>
            <p className="text-lg font-semibold text-ink">{formatMoney(locked + pending, currency)}</p>
          </div>
          <WalletHairlineVertical />
          <div className="flex flex-1 flex-col gap-1 px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Total</p>
            <p className="text-lg font-semibold text-ink">{formatMoney(total, currency)}</p>
          </div>
        </div>
        <div className="relative"><WalletHairline /></div>
        <div className="relative flex flex-row gap-3 p-4">
          <Button
            label="Add Money"
            variant="active"
            size="lg"
            corner="2xl"
            className="min-w-0 flex-1 basis-0"
            onClick={() => router.push('/wallet/add')}
            type="button"
          />
          {available > 0 ? (
            <Button
              label="Withdraw"
              variant="secondary"
              size="lg"
              corner="2xl"
              className="min-w-0 flex-1 basis-0"
              onClick={() => router.push('/wallet/withdraw')}
            />
          ) : null}
        </div>
      </div>

      {hasLockedFunds ? (
        <div className="flex shrink-0 flex-col gap-2">
          <LockedNotice amount={formatMoney(locked + pending, currency)} />
          <ProjectCommitmentList currency={currency} />
        </div>
      ) : null}

      <section className="relative z-0 flex shrink-0 flex-col gap-3">
        <span className="flex flex-row items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">Recent activity</h2>
          {(activity.data?.length ?? 0) > 0 ? (
            <Link href="/wallet/history" className="text-base font-semibold text-active active:opacity-80">
              View all
            </Link>
          ) : null}
        </span>
        {activity.isError ? <InlineError error={activity.error} /> : null}
        {activity.isPending ? (
          <ActivityCardListSkeleton count={3} />
        ) : preview.length === 0 ? (
          <EmptyState
            layout="list"
            icon="notifications-outline"
            title="No transactions yet"
            message="Deposits and payments for requests will show up here."
          />
        ) : (
          <div>
            {preview.map((row, index) => (
              <WalletActivityRow
                key={row.id!}
                row={row}
                currency={currency}
                showDivider={index > 0}
                to={walletActivityHref(row)}
              />
            ))}
          </div>
        )}
      </section>
    </FlowScreen>
  );
}

function WalletHairline() {
  return <div className="h-px bg-hairline" />;
}

function WalletHairlineVertical() {
  return <span className="w-px bg-hairline" aria-hidden />;
}

function LockedNotice({ amount, className }: { amount: string; className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-row items-center gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3.5',
        className,
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-warning-soft">
        <IonIcon icon={ionIcons['time-outline']} size={18} color="#B45309" />
      </span>
      <p className="flex-1 text-sm leading-5 text-muted">
        <span className="font-semibold text-ink">{amount}</span> is locked because it&apos;s committed to an active
        request or project.
      </p>
    </div>
  );
}

/** Where project money is held, so a locked balance is never unexplained. */
function ProjectCommitmentList({ currency }: { currency: string }) {
  const commitments = useMyProjectCommitments();
  if (!commitments.data?.length) return null;

  return (
    <ul className="flex flex-col divide-y divide-hairline rounded-2xl border border-hairline bg-elevated px-4">
      {commitments.data.map((row, index) => (
        <li key={`${row.project_id}-${index}`}>
          <Link
            href={`/project/${row.project_id}?tab=decisions`}
            className="flex items-center justify-between gap-3 py-3 active:opacity-80"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-ink">
                {row.project_title}
              </span>
              <span className="block truncate text-xs text-muted">
                {row.label} · {commitmentStatusLabel(row.status)}
              </span>
            </span>
            <span className="text-sm font-semibold text-ink">
              {formatMoney(row.amount_kobo / 100, currency)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
