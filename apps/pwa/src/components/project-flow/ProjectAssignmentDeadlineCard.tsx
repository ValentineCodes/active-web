'use client';

import { useEffect, useState } from 'react';
import { isPast } from 'date-fns';

import { RequestCallout } from '@/components/request-flow/RequestCallout';
import {
  formatDeliveryInDuration,
  formatDeliveryRemaining,
  type DeliveryDurationUnit,
} from '@/features/requests/delivery-duration';
import { formatDeliveryInstantLabel } from '@/features/requests/engagement-lifecycle';
import { formatDetailDeadlineRelative } from '@/lib/format';

export function ProjectAssignmentDeadlineCard({
  dueAt,
  status,
  commencedAt,
  proposedDeliveryDurationValue,
  proposedDeliveryDurationUnit,
}: {
  dueAt: string | null;
  status: string;
  commencedAt?: string | null;
  proposedDeliveryDurationValue?: number | null;
  proposedDeliveryDurationUnit?: DeliveryDurationUnit | null;
}) {
  const [now, setNow] = useState(() => new Date());

  const hasBindingDeadline = status === 'commenced';
  const showProposedDelivery = !hasBindingDeadline;

  const showLiveCountdown = status === 'commenced';

  useEffect(() => {
    if (!dueAt || !showLiveCountdown) return;
    const handle = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(handle);
  }, [dueAt, showLiveCountdown]);

  if (status === 'completed') return null;

  if (showProposedDelivery) {
    if (
      proposedDeliveryDurationValue == null ||
      !proposedDeliveryDurationUnit
    ) {
      return null;
    }
    return (
      <RequestCallout tone="info" title="Proposed delivery">
        <p className="text-sm font-semibold text-ink">
          {formatDeliveryInDuration(proposedDeliveryDurationValue, proposedDeliveryDurationUnit)}
        </p>
      </RequestCallout>
    );
  }

  if (!dueAt) return null;

  const deadline = new Date(dueAt);
  const overdue = status === 'commenced' && isPast(deadline);
  const countdown = formatDeliveryRemaining(dueAt, now);
  const calendarLabel = formatDeliveryInstantLabel(dueAt, null);

  const title = overdue ? 'Past delivery deadline' : 'Delivery deadline';

  return (
    <RequestCallout tone={overdue ? 'danger' : 'warning'} title={title}>
      <div className="flex flex-col gap-1">
        {showLiveCountdown && countdown ? (
          <p className="text-sm font-semibold text-ink">{countdown}</p>
        ) : (
          <p className="text-sm text-ink">{formatDetailDeadlineRelative(dueAt)}</p>
        )}
        {status === 'commenced' && calendarLabel ? (
          <p className="text-sm text-muted">{calendarLabel}</p>
        ) : null}
      </div>
    </RequestCallout>
  );
}