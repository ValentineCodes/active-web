'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@/lib/navigation';

import { InsufficientWalletSheet } from '@/components/request-flow/InsufficientWalletSheet';
import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { MoneyAmountInput } from '@/components/ui/MoneyAmountInput';
import { MARKET } from '@/config';
import {
  koboToMajor,
  projectCommitmentLimits,
  projectCommitmentPresets,
} from '@/features/projects/project-funding';
import { useSetProjectCommitment, type FundingDecision } from '@/features/projects/project-funding-api';
import { useMyWallet } from '@/features/wallet/api';
import { savePendingFollowUp } from '@/features/auth/pending-follow-up';
import { walletLockShortfallMajor, walletTopUpPath } from '@/features/wallet/top-up';
import { formatMoney } from '@/lib/format';
import { isInsufficientWalletBalanceError, toUserMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/cn';
import { toast } from 'sonner';

const INSUFFICIENT_WALLET_MESSAGE =
  'You don\u2019t have enough available money in your wallet. Add money, then try again.';

type InsufficientWalletPrompt = {
  message: string;
  requiredLockMajor: number;
  amountMajor: number;
};

/** Remembered on this device once someone dismisses the note about how money is held. */
const HOLD_NOTE_HIDDEN_KEY = 'active:project-hold-note-hidden';

function isHoldNoteHidden() {
  try {
    return localStorage.getItem(HOLD_NOTE_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

function hideHoldNote() {
  try {
    localStorage.setItem(HOLD_NOTE_HIDDEN_KEY, '1');
  } catch {
    // Storage blocked: the note stays hidden until the sheet is next mounted.
  }
}

/** Set, change or withdraw my commitment to one funding decision. */
export function ProjectCommitSheet({
  open,
  projectId,
  decision,
  minContributionKobo,
  initialAmountMajor = null,
  onClose,
  onCommitted,
}: {
  open: boolean;
  projectId: string;
  decision: FundingDecision;
  minContributionKobo: number;
  /** Amount to prefill after returning from a wallet top-up. */
  initialAmountMajor?: number | null;
  onClose: () => void;
  onCommitted?: (amountMajor: number) => void;
}) {
  const [noteHidden, setNoteHidden] = useState(isHoldNoteHidden);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState('');
  const [insufficient, setInsufficient] = useState<InsufficientWalletPrompt | null>(null);
  const commit = useSetProjectCommitment(projectId);
  const wallet = useMyWallet();

  const limits = projectCommitmentLimits({
    amountKobo: decision.amount_kobo,
    committedKobo: decision.committed_kobo,
    myCommitmentKobo: decision.my_commitment_kobo,
    minContributionKobo,
  });
  const minMajor = koboToMajor(limits.minKobo);
  const maxMajor = koboToMajor(limits.maxKobo);
  const mineMajor = koboToMajor(decision.my_commitment_kobo);
  const presets = useMemo(() => projectCommitmentPresets(minMajor, maxMajor), [maxMajor, minMajor]);

  useEffect(() => {
    if (!open) return;
    const prefill = initialAmountMajor ?? (mineMajor > 0 ? mineMajor : null);
    setAmount(prefill ? String(prefill) : '');
    const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [initialAmountMajor, mineMajor, open]);

  const submit = useCallback(() => {
    const major = Number(amount);
    if (!major || Number.isNaN(major)) {
      toast.warning('Enter an amount');
      return;
    }
    if (major < minMajor) {
      toast.warning(`Minimum is ${formatMoney(minMajor, MARKET.currency)}.`);
      return;
    }
    if (major > maxMajor) {
      toast.warning(`Maximum is ${formatMoney(maxMajor, MARKET.currency)}.`);
      return;
    }

    // Only the increase over what is already reserved has to be available.
    const extra = major - mineMajor;
    const openTopUp = (message: string) => {
      onClose();
      setInsufficient({ message, requiredLockMajor: extra, amountMajor: major });
    };
    if (wallet.isSuccess && extra > 0 && walletLockShortfallMajor(extra, wallet.data.available) > 0) {
      openTopUp(INSUFFICIENT_WALLET_MESSAGE);
      return;
    }

    commit.mutate(
      { obligationId: decision.id, amountMajor: major },
      {
        onSuccess: () => {
          onClose();
          onCommitted?.(major);
        },
        onError: (error) => {
          if (isInsufficientWalletBalanceError(error)) {
            openTopUp(toUserMessage(error));
            return;
          }
          toast.error(toUserMessage(error));
        },
      },
    );
  }, [
    amount,
    commit,
    decision.id,
    maxMajor,
    minMajor,
    mineMajor,
    onClose,
    onCommitted,
    wallet.data,
    wallet.isSuccess,
  ]);

  const withdraw = () =>
    commit.mutate(
      { obligationId: decision.id, amountMajor: 0 },
      {
        onSuccess: () => {
          toast.success('Commitment withdrawn');
          onClose();
        },
        onError: (error) => toast.error(toUserMessage(error)),
      },
    );

  return (
    <>
      <VaulSheet
        open={open}
        onClose={() => {
          if (!commit.isPending) onClose();
        }}
        dismissible={!commit.isPending}
        className="max-h-[85dvh]"
      >
        <div className="flex flex-col gap-5">
          <h2 className="text-2xl font-bold text-ink">
            {mineMajor > 0 ? 'Your commitment' : 'Contribute'}
          </h2>

          <div className="flex flex-col gap-2">
            <div className="rounded-2xl bg-surface px-5 py-4">
              <MoneyAmountInput
                inputRef={inputRef}
                accessibilityLabel="Contribution amount"
                value={amount}
                onChangeText={(text) => setAmount(text.replace(/[^\d.]/g, ''))}
                trailing={
                  <div className="flex flex-col items-end pl-3">
                    <span className="text-xs font-medium text-muted">Available</span>
                    {wallet.isPending ? (
                      <span className="text-sm font-semibold text-subtle">…</span>
                    ) : wallet.isError ? (
                      <span className="text-sm font-semibold text-danger">—</span>
                    ) : (
                      <span className="text-sm font-semibold text-ink">
                        {formatMoney(
                          wallet.data?.available ?? 0,
                          wallet.data?.currency ?? MARKET.currency,
                        )}
                      </span>
                    )}
                  </div>
                }
              />
            </div>
            {presets.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={cn(
                      'rounded-xl px-4 py-2.5 text-base font-semibold active:opacity-90',
                      Number(amount) === preset
                        ? 'border border-active bg-surface text-active'
                        : 'bg-surface text-muted',
                    )}
                    onClick={() => setAmount(String(preset))}
                  >
                    {formatMoney(preset, MARKET.currency)}
                  </button>
                ))}
              </div>
            ) : null}
            <p className="text-sm text-muted">
              Min {formatMoney(minMajor, MARKET.currency)} · Max{' '}
              {formatMoney(maxMajor, MARKET.currency)}
            </p>
            {noteHidden ? null : (
              <div className="flex items-start gap-2.5 rounded-xl bg-info-soft px-3 py-2.5">
                <span className="mt-0.5 flex text-info">
                  <IonIcon icon={ionIcons['information-circle-outline']} size={16} />
                </span>
                <div className="flex min-w-0 flex-col items-end gap-1">
                  <p className="text-xs leading-5 text-muted">
                    The money is reserved from your wallet, not paid. It comes back if this funding
                    expires or is cancelled. Once the target is reached you can no longer withdraw it.
                  </p>
                  <button
                    type="button"
                    className="text-xs font-semibold text-info active:opacity-90"
                    onClick={() => {
                      hideHoldNote();
                      setNoteHidden(true);
                    }}
                  >
                    Don&apos;t show again
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Button
              label={commit.isPending ? 'Saving…' : mineMajor > 0 ? 'Update' : 'Contribute'}
              variant="active"
              size="lg"
              corner="2xl"
              loading={commit.isPending}
              disabled={commit.isPending}
              onClick={submit}
            />
            {mineMajor > 0 ? (
              <Button
                label="Withdraw my commitment"
                variant="secondary"
                size="lg"
                corner="2xl"
                disabled={commit.isPending}
                onClick={withdraw}
              />
            ) : null}
          </div>
        </div>
      </VaulSheet>

      <InsufficientWalletSheet
        open={insufficient !== null}
        onClose={() => setInsufficient(null)}
        onAddMoney={() => {
          const prompt = insufficient;
          if (!prompt) return;
          savePendingFollowUp({
            kind: 'wallet_project_contribute',
            projectId,
            obligationId: decision.id,
            amountMajor: prompt.amountMajor,
          });
          setInsufficient(null);
          router.push(
            walletTopUpPath({
              returnTo: `/project/${projectId}?tab=decisions`,
              requiredLockMajor: prompt.requiredLockMajor,
              availableMajor: wallet.data?.available ?? 0,
            }),
          );
        }}
      />
    </>
  );
}
