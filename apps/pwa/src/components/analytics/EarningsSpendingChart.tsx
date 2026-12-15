'use client';

import { format, parseISO } from 'date-fns';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { PersonalAnalyticsSeriesPoint } from '@/features/analytics/types';
import { koboToMajor } from '@/features/wallet/kobo';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/cn';

const CHART_HEIGHT = 120;
const BAR_GAP = 4;
const Y_TICK_COUNT = 4;

function chartAxisMax(dataMax: number): number {
  if (dataMax <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(dataMax));
  const normalized = dataMax / magnitude;
  const nice =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

type ChartBarTooltipProps = {
  bucketTitle: string;
  earnedLabel: string;
  spentLabel: string;
};

function ChartBarTooltip({
  bucketTitle,
  earnedLabel,
  spentLabel,
}: ChartBarTooltipProps) {
  return (
    <>
      <p className="text-xs font-semibold text-ink">{bucketTitle}</p>
      <p className="mt-1 text-xs text-muted">
        <span className="font-medium text-active">Earned</span> {earnedLabel}
      </p>
      <p className="text-xs text-muted">
        <span className="font-medium text-ink">Spent</span> {spentLabel}
      </p>
    </>
  );
}

function chartYTickValues(axisMax: number): number[] {
  if (axisMax <= 0) return [0];
  const step = axisMax / Y_TICK_COUNT;
  return Array.from({ length: Y_TICK_COUNT + 1 }, (_, index) =>
    Math.round(axisMax - index * step),
  );
}

export function EarningsSpendingChart({
  series,
  currency,
  bucketUnit,
  className,
}: {
  series: PersonalAnalyticsSeriesPoint[];
  currency: string;
  bucketUnit: 'day' | 'week';
  className?: string;
}) {
  const [selectedBucketDate, setSelectedBucketDate] = useState<string | null>(null);
  const [tooltipCenterX, setTooltipCenterX] = useState<number | null>(null);
  const [tooltipTop, setTooltipTop] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const barButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const { bars, axisMax, yTicks, hasActivity } = useMemo(() => {
    let max = 0;
    let activity = false;
    for (const point of series) {
      const earned = koboToMajor(point.earnedKobo);
      const spent = koboToMajor(point.spentKobo);
      if (earned > 0 || spent > 0) activity = true;
      max = Math.max(max, earned, spent);
    }
    const activeBars = series.filter(
      (point) => point.earnedKobo > 0 || point.spentKobo > 0,
    );
    const scaledMax = chartAxisMax(max);
    return {
      bars: activeBars,
      axisMax: scaledMax,
      yTicks: chartYTickValues(scaledMax),
      hasActivity: activity,
    };
  }, [series]);

  const selectedBar = useMemo(
    () => bars.find((point) => point.bucketDate === selectedBucketDate) ?? null,
    [bars, selectedBucketDate],
  );

  const syncTooltipPosition = useCallback(() => {
    if (!selectedBucketDate) {
      setTooltipCenterX(null);
      setTooltipTop(null);
      return;
    }
    const anchor = barButtonRefs.current.get(selectedBucketDate);
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    setTooltipCenterX(rect.left + rect.width / 2);
    setTooltipTop(rect.top);
  }, [selectedBucketDate]);

  useLayoutEffect(() => {
    syncTooltipPosition();
  }, [syncTooltipPosition, selectedBar]);

  useEffect(() => {
    if (!selectedBucketDate) return;
    const onViewportChange = () => syncTooltipPosition();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [selectedBucketDate, syncTooltipPosition]);

  useEffect(() => {
    if (!selectedBucketDate) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (plotRef.current?.contains(target)) return;
      if (tooltipRef.current?.contains(target)) return;
      setSelectedBucketDate(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [selectedBucketDate]);

  const selectedTooltipCopy = useMemo(() => {
    if (!selectedBar) return null;
    const earnedLabel = formatMoney(koboToMajor(selectedBar.earnedKobo), currency);
    const spentLabel = formatMoney(koboToMajor(selectedBar.spentKobo), currency);
    let bucketTitle = selectedBar.bucketDate;
    try {
      bucketTitle = format(parseISO(selectedBar.bucketDate), 'MMM d, yyyy');
    } catch {
      bucketTitle = selectedBar.bucketDate;
    }
    return { bucketTitle, earnedLabel, spentLabel };
  }, [currency, selectedBar]);

  if (!hasActivity) {
    return (
      <p
        className={cn(
          'rounded-2xl border border-hairline bg-surface px-4 py-8 text-center text-sm text-muted',
          className,
        )}
      >
        No earnings or spending in this period.
      </p>
    );
  }

  const unitLabel = bucketUnit === 'week' ? 'Weekly' : 'Daily';

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <h3 className="text-sm font-semibold text-ink">{unitLabel} activity</h3>
      <div className="overflow-x-auto rounded-2xl border border-hairline bg-elevated px-3 pb-3 pt-4">
        <div
          className="flex min-w-min items-stretch gap-2"
          role="group"
          aria-label={`${unitLabel} earnings versus spending chart`}
        >
          <div
            className="flex w-14 shrink-0 flex-col justify-between border-r border-hairline pr-2"
            aria-hidden
            style={{ height: CHART_HEIGHT }}
          >
            {yTicks.map((tick) => (
              <span
                key={tick}
                className="text-right text-[10px] font-medium tabular-nums leading-none text-subtle"
              >
                {formatMoney(tick, currency)}
              </span>
            ))}
          </div>
          <div ref={plotRef} className="flex items-end gap-1">
            {bars.map((point) => {
              const earnedMajor = koboToMajor(point.earnedKobo);
              const spentMajor = koboToMajor(point.spentKobo);
              const earnedH =
                earnedMajor > 0
                  ? Math.max(2, Math.round((earnedMajor / axisMax) * CHART_HEIGHT))
                  : 0;
              const spentH =
                spentMajor > 0
                  ? Math.max(2, Math.round((spentMajor / axisMax) * CHART_HEIGHT))
                  : 0;
              const label = point.bucketDate.slice(5);
              const selected = selectedBucketDate === point.bucketDate;
              const earnedLabel = formatMoney(earnedMajor, currency);
              const spentLabel = formatMoney(spentMajor, currency);
              let bucketTitle = point.bucketDate;
              try {
                bucketTitle = format(parseISO(point.bucketDate), 'MMM d, yyyy');
              } catch {
                bucketTitle = point.bucketDate;
              }
              return (
                <button
                  key={point.bucketDate}
                  ref={(node) => {
                    if (node) barButtonRefs.current.set(point.bucketDate, node);
                    else barButtonRefs.current.delete(point.bucketDate);
                  }}
                  type="button"
                  aria-expanded={selected}
                  aria-label={`${bucketTitle}: earned ${earnedLabel}, spent ${spentLabel}`}
                  onClick={() =>
                    setSelectedBucketDate((current) =>
                      current === point.bucketDate ? null : point.bucketDate,
                    )
                  }
                  className={cn(
                    'relative flex min-w-11 touch-manipulation flex-col items-center gap-1 rounded-xl px-1 py-1 active:opacity-90',
                    selected ? 'bg-surface' : 'bg-transparent',
                  )}
                >
                  <div
                    className="flex min-h-11 min-w-11 items-end justify-center gap-0.5"
                    style={{ height: CHART_HEIGHT }}
                  >
                    <div
                      className="w-2 rounded-sm bg-active"
                      style={{ height: earnedH }}
                      aria-hidden
                    />
                    <div
                      className="w-2 rounded-sm bg-muted/60"
                      style={{ height: spentH, marginLeft: BAR_GAP }}
                      aria-hidden
                    />
                  </div>
                  <span className="text-[10px] font-medium text-subtle">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-active" aria-hidden />
          Earned
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-muted/60" aria-hidden />
          Spent
        </span>
      </div>
      {selectedTooltipCopy &&
      tooltipCenterX !== null &&
      tooltipTop !== null &&
      typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tooltipRef}
              role="tooltip"
              className="pointer-events-auto fixed z-50 w-max max-w-48 -translate-x-1/2 -translate-y-full rounded-xl border border-hairline bg-elevated px-3 py-2 text-left shadow-card"
              style={{
                top: tooltipTop - 8,
                left: tooltipCenterX,
                visibility: tooltipTop > 0 ? 'visible' : 'hidden',
              }}
            >
              <ChartBarTooltip {...selectedTooltipCopy} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export { chartAxisMax, chartYTickValues };