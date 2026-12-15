'use client';

import { useMemo, useState } from 'react';
import { format } from 'date-fns';

import Link from '@/components/AppLink';
import { EarningsSpendingChart } from '@/components/analytics/EarningsSpendingChart';
import { FlowScreen } from '@/components/layout/FlowScreen';
import { CrownSummary } from '@/components/profile/CrownSummary';
import { AnalyticsPageSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { useMyAnalytics } from '@/features/analytics/api';
import {
  ANALYTICS_PERIODS,
  analyticsPeriodBounds,
  type AnalyticsPeriodKey,
} from '@/features/analytics/period';
import { useMyReputation, useMyReputationHistory } from '@/features/profile/reputation-api';
import { useMyWallet } from '@/features/wallet/api';
import { koboToMajor } from '@/features/wallet/kobo';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { useRouter } from '@/lib/navigation';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

function MetricCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-hairline bg-elevated p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">{label}</p>
      <p className="text-xl font-bold text-ink">{value}</p>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

function MarketplaceRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-row items-center justify-between gap-3 py-2">
      <p className="text-sm text-muted">{label}</p>
      <p className="text-base font-semibold text-ink">{value}</p>
    </div>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="text-base font-semibold text-ink">{children}</h2>;
}

export function AnalyticsPage() {
  const router = useRouter();
  const [periodKey, setPeriodKey] = useState<AnalyticsPeriodKey>('30d');
  const bounds = useMemo(() => analyticsPeriodBounds(periodKey), [periodKey]);

  const analytics = useMyAnalytics(periodKey);
  const wallet = useMyWallet();
  const reputation = useMyReputation();
  const crownHistory = useMyReputationHistory({
    limit: 10,
    periodStart: bounds.periodStart,
    periodEnd: bounds.periodEnd,
  });

  const currency = wallet.data?.currency ?? 'NGN';

  const money = useMemo(() => {
    const fin = analytics.data?.financial;
    if (!fin) return null;
    return {
      earned: formatMoney(koboToMajor(fin.earnedKobo), currency),
      spent: formatMoney(koboToMajor(fin.spentKobo), currency),
      withdrawn: formatMoney(koboToMajor(fin.withdrawnKobo), currency),
      pendingWithdrawal: formatMoney(koboToMajor(fin.pendingWithdrawalKobo), currency),
      refund:
        fin.refundKobo > 0 ? formatMoney(koboToMajor(fin.refundKobo), currency) : null,
      available: wallet.data ? formatMoney(wallet.data.available, currency) : '—',
    };
  }, [analytics.data?.financial, currency, wallet.data]);

  if (showQuerySkeleton(analytics) || showQuerySkeleton(wallet)) {
    return (
      <FlowScreen title="Analytics" onBack={() => router.back()}>
        <AnalyticsPageSkeleton />
      </FlowScreen>
    );
  }

  if (analytics.isError) {
    return (
      <FlowScreen title="Analytics" onBack={() => router.back()}>
        <EmptyState
          icon="pulse-outline"
          title="Analytics unavailable"
          message="Refresh when you are back online."
          action={{
            label: 'Try again',
            onPress: () => void analytics.refetch(),
          }}
        />
        <InlineError error={analytics.error} />
      </FlowScreen>
    );
  }

  const snapshot = analytics.data;
  const marketplace = snapshot?.marketplace;
  const rep = reputation.data;

  return (
    <FlowScreen title="Analytics" onBack={() => router.back()} bodyClassName="flex flex-col gap-8">
      <section
        aria-label="Date range"
        className="flex shrink-0 flex-col gap-2"
      >
        <SectionTitle>Period</SectionTitle>
        <div className="flex flex-row items-center gap-2 overflow-x-auto overflow-y-visible pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ANALYTICS_PERIODS.map((period) => (
          <button
            key={period.key}
            type="button"
            onClick={() => setPeriodKey(period.key)}
            className={cn(
              'shrink-0 rounded-full border px-4 py-2 text-sm font-medium active:opacity-90',
              periodKey === period.key
                ? 'border-active bg-active/10 text-active'
                : 'border-hairline bg-surface text-muted',
            )}
          >
            {period.label}
          </button>
        ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-row items-center justify-between gap-2">
          <SectionTitle>Financial overview</SectionTitle>
          <Link href="/wallet" className="text-sm font-medium text-active active:opacity-80">
            View wallet
          </Link>
        </div>
        {money ? (
          <div className="grid grid-cols-2 gap-3">
            <MetricCard label="Total earned" value={money.earned} />
            <MetricCard label="Total spent" value={money.spent} />
            <MetricCard label="Total withdrawn" value={money.withdrawn} />
            <MetricCard
              label="In withdrawal queue"
              value={money.pendingWithdrawal}
              hint="Pending bank payouts"
            />
            <MetricCard
              label="Available balance"
              value={money.available}
              hint="Current wallet balance"
            />
          </div>
        ) : null}
        {money?.refund ? (
          <p className="text-xs text-muted">Refunds in period: {money.refund}</p>
        ) : null}
        {snapshot ? (
          <EarningsSpendingChart
            series={snapshot.financialSeries}
            currency={currency}
            bucketUnit={snapshot.bucketUnit}
          />
        ) : null}
      </section>

      {marketplace ? (
        <section className="flex flex-col gap-3">
          <SectionTitle>Marketplace activity</SectionTitle>
          <div className="divide-y divide-hairline rounded-2xl border border-hairline bg-elevated px-4">
            <MarketplaceRow label="Requests created" value={marketplace.requestsCreated} />
            <MarketplaceRow label="Requests fulfilled" value={marketplace.requestsFulfilled} />
            <MarketplaceRow label="Responses submitted" value={marketplace.responsesSubmitted} />
            <MarketplaceRow label="Responses accepted" value={marketplace.responsesAccepted} />
            <MarketplaceRow label="Projects joined" value={marketplace.projectsJoined} />
            <MarketplaceRow label="Projects completed" value={marketplace.projectsCompleted} />
            <MarketplaceRow
              label="Engagements completed"
              value={marketplace.engagementsCompleted}
            />
          </div>
          {marketplace.completionRatePercent !== null ? (
            <p className="text-sm text-muted">
              Engagement completion rate:{' '}
              <span className="font-semibold text-ink">{marketplace.completionRatePercent}%</span>
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <SectionTitle>Crown progress</SectionTitle>
        <CrownSummary
          tier={rep?.crown_tier ?? 'none'}
          points={rep?.points_main ?? 0}
          shield={rep?.shield_remaining ?? 0}
          nextTier={rep?.next_tier ?? null}
          pointsToNext={rep?.points_to_next_tier ?? null}
          loading={reputation.isPending}
        />
        <p className="text-sm font-medium text-ink">Changes in this period</p>
        {crownHistory.isPending ? (
          <p className="text-sm text-muted">Loading history…</p>
        ) : crownHistory.isError ? (
          <InlineError error={crownHistory.error} />
        ) : (crownHistory.data?.length ?? 0) === 0 ? (
          <p className="text-sm text-muted">No Crown changes in this period.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {crownHistory.data?.map((item) => (
              <li
                key={item.ledger_id}
                className="rounded-xl border border-hairline bg-elevated p-3"
              >
                <p className="text-base font-medium text-ink">{item.reason}</p>
                <p className="mt-1 text-sm text-muted">
                  {item.delta_main !== 0
                    ? `${item.delta_main > 0 ? '+' : ''}${item.delta_main} pts · `
                    : ''}
                  {item.delta_shield !== 0
                    ? `${item.delta_shield > 0 ? '+' : ''}${item.delta_shield} shield · `
                    : ''}
                  {item.source}
                </p>
                <p className="text-xs text-subtle">
                  {format(new Date(item.created_at), 'MMM d, yyyy · h:mm a')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </FlowScreen>
  );
}