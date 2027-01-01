'use client';

import { GiveMoneyIcon } from '@/components/project-flow/GiveMoneyIcon';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

type ProjectFundingCardProps = {
  budgetLabel: string;
  contributedLabel: string;
  progressPct: number;
  whenLabel: string;
  locationLabel: string;
  onOpenContribute?: () => void;
  onOpenInvite?: () => void;
};

export function ProjectFundingCard({
  budgetLabel,
  contributedLabel,
  progressPct,
  whenLabel,
  locationLabel,
  onOpenContribute,
  onOpenInvite,
}: ProjectFundingCardProps) {
  const colors = useColors();
  return (
    <div className="shadow-card flex w-full shrink-0 flex-col gap-4 overflow-hidden rounded-2xl border border-hairline bg-elevated p-4">
      <div className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0 flex-1 gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Estimated budget</p>
          <p className="text-3xl font-bold text-active">{budgetLabel}</p>
        </div>
        {onOpenContribute ? (
          <button
            type="button"
            aria-label="Contribute"
            onClick={onOpenContribute}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-active text-on-brand active:opacity-90"
          >
            <GiveMoneyIcon />
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-ink">{contributedLabel}</p>
        <div className="h-2 overflow-hidden rounded-full bg-hairline">
          <div className="h-full bg-active" style={{ width: `${progressPct}%` }} />
        </div>
        {onOpenInvite ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenInvite}
              className="shrink-0 text-sm font-semibold text-active active:opacity-90"
            >
              Invite
            </button>
          </div>
        ) : null}
      </div>

      <div className="h-px bg-hairline" />

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-row items-center gap-1.5">
            <IonIcon icon={ionIcons['hourglass-outline']} size={14} color={colors.subtle} />
            <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Target date</p>
          </div>
          <p className="text-base font-semibold break-words text-ink">{whenLabel}</p>
        </div>
        <div className="w-px self-stretch bg-hairline" />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-row items-center gap-1.5">
            <IonIcon icon={ionIcons['navigate-outline']} size={14} color={colors.subtle} />
            <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Location</p>
          </div>
          <p className="text-base font-semibold break-words text-ink">{locationLabel}</p>
        </div>
      </div>
    </div>
  );
}