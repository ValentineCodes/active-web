'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { MARKET } from '@/config';
import {
  FUNDING_WINDOW_OPTIONS,
  useFundAndAcceptWorker,
  useOpenWorkerFunding,
  type FundingWindowHours,
} from '@/features/projects/project-funding-api';
import { useMyWallet } from '@/features/wallet/api';
import { walletTopUpPath } from '@/features/wallet/top-up';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { useRouter } from '@/lib/navigation';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

export type WorkerToFund = { assignmentId: string; name: string; feeMajor: number };

export function FundingWindowPicker({
  value,
  onChange,
}: {
  value: FundingWindowHours;
  onChange: (value: FundingWindowHours) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-ink">Give contributors</p>
      <div className="flex flex-wrap gap-2">
        {FUNDING_WINDOW_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            className={cn(
              'rounded-xl px-4 py-2.5 text-base font-semibold active:opacity-90',
              value === option.value
                ? 'border border-active bg-surface text-active'
                : 'bg-surface text-muted',
            )}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** How the creator wants to secure a worker's fee before accepting them. */
export function ProjectWorkerFundingSheet({
  projectId,
  worker,
  onClose,
}: {
  projectId: string;
  worker: WorkerToFund | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const wallet = useMyWallet();
  const payNow = useFundAndAcceptWorker(projectId);
  const openFunding = useOpenWorkerFunding(projectId);
  const [windowHours, setWindowHours] = useState<FundingWindowHours>(48);
  const busy = payNow.isPending || openFunding.isPending;
  const fee = worker?.feeMajor ?? 0;
  const short = wallet.isSuccess && wallet.data.available < fee;

  return (
    <VaulSheet
      open={worker !== null}
      onClose={() => {
        if (!busy) onClose();
      }}
      dismissible={!busy}
    >
      {worker ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl font-bold text-ink">Secure the fee</h2>
            <p className="text-base text-muted">
              {worker.name}&apos;s fee of{' '}
              <span className="font-semibold text-ink">{formatMoney(fee, MARKET.currency)}</span> has
              to be secured before you accept them.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Button
              label={
                payNow.isPending
                  ? 'Accepting…'
                  : short
                    ? 'Add money to pay it myself'
                    : 'Pay it myself and accept'
              }
              variant="active"
              size="lg"
              corner="2xl"
              loading={payNow.isPending}
              disabled={busy}
              onClick={() => {
                if (short) {
                  router.push(
                    walletTopUpPath({
                      returnTo: `/project/${projectId}?tab=workers`,
                      requiredLockMajor: fee,
                      availableMajor: wallet.data.available,
                    }),
                  );
                  return;
                }
                payNow.mutate(worker.assignmentId, {
                  onSuccess: () => {
                    toast.success('Worker accepted');
                    onClose();
                  },
                  onError: (error) => toast.error(toUserMessage(error)),
                });
              }}
            />
            <p className="text-sm text-muted">
              Wallet balance: {formatMoney(wallet.data?.available ?? 0, MARKET.currency)}
            </p>
          </div>

          <div className="flex flex-col gap-3 border-t border-hairline pt-4">
            <FundingWindowPicker value={windowHours} onChange={setWindowHours} />
            <Button
              label={openFunding.isPending ? 'Opening…' : 'Ask for contributions'}
              variant="secondary"
              size="lg"
              corner="2xl"
              loading={openFunding.isPending}
              disabled={busy}
              onClick={() =>
                openFunding.mutate(
                  { assignmentId: worker.assignmentId, windowHours },
                  {
                    onSuccess: () => {
                      onClose();
                      router.push(`/project/${projectId}?tab=decisions`);
                    },
                    onError: (error) => toast.error(toUserMessage(error)),
                  },
                )
              }
            />
            <p className="text-sm text-muted">
              You can contribute too. Once it is fully funded, you accept the worker.
            </p>
          </div>
        </div>
      ) : null}
    </VaulSheet>
  );
}
