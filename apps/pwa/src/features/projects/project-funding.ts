import type { Database } from '@/lib/supabase/database.types';

type Enums = Database['public']['Enums'];
type BadgeTone = 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';

export function koboToMajor(kobo: number): number {
  return kobo / 100;
}

/** Progress against the estimated budget. Full at 100%; money can keep going past it. */
export function projectFundingProgressPct(contributedKobo: number, budgetKobo: number): number {
  if (budgetKobo <= 0) return 0;
  return Math.min(100, Math.round((contributedKobo / budgetKobo) * 100));
}

/**
 * What one person may set their total commitment to. The project minimum never blocks
 * filling an exact remainder smaller than it. Mirrors `set_project_commitment`.
 */
export function projectCommitmentLimits(input: {
  amountKobo: number;
  committedKobo: number;
  myCommitmentKobo: number;
  minContributionKobo: number;
}): { minKobo: number; maxKobo: number } {
  const maxKobo = Math.max(0, input.amountKobo - input.committedKobo + input.myCommitmentKobo);
  return { minKobo: Math.min(input.minContributionKobo, maxKobo), maxKobo };
}

const PRESET_CANDIDATES = [
  500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000,
];
const MAX_PRESETS = 6;

/** Quick-pick naira amounts; always offers the minimum and the exact maximum. */
export function projectCommitmentPresets(minMajor: number, maxMajor: number): number[] {
  if (maxMajor <= 0) return [];
  const inner = PRESET_CANDIDATES.filter((value) => value > minMajor && value < maxMajor);
  const slots = MAX_PRESETS - 2;
  const picked =
    inner.length <= slots
      ? inner
      : Array.from(
          { length: slots },
          (_, i) => inner[Math.round(((i + 1) / (slots + 1)) * (inner.length - 1))]!,
        );
  return [...new Set([minMajor, ...picked, maxMajor])].sort((a, b) => a - b);
}

const FUNDING_STATUS: Record<Enums['project_obligation_status'], { label: string; tone: BadgeTone }> =
  {
    open: { label: 'Open', tone: 'active' },
    funded: { label: 'Passed', tone: 'brand' },
    executed: { label: 'Executed', tone: 'neutral' },
    expired: { label: 'Expired', tone: 'warning' },
    cancelled: { label: 'Cancelled', tone: 'neutral' },
  };

export function fundingDecisionBadge(status: Enums['project_obligation_status']) {
  return FUNDING_STATUS[status];
}

const PAYMENT_STATUS: Record<
  Enums['project_payment_decision_status'],
  { label: string; tone: BadgeTone }
> = {
  open: { label: 'Open', tone: 'active' },
  passed: { label: 'Passed', tone: 'brand' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export function paymentDecisionBadge(status: Enums['project_payment_decision_status']) {
  return PAYMENT_STATUS[status];
}

const COMMITMENT_LABELS: Record<Enums['project_commitment_status'], string> = {
  reserved: 'Reserved',
  secured: 'Secured',
  paid: 'Paid to worker',
  released: 'Returned',
  refunded: 'Refunded',
  applied: 'Covered a removal',
};

export function commitmentStatusLabel(status: Enums['project_commitment_status']): string {
  return COMMITMENT_LABELS[status];
}
