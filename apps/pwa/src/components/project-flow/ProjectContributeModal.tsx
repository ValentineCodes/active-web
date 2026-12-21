'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@/lib/navigation';

import { InsufficientWalletSheet } from '@/components/request-flow/InsufficientWalletSheet';
import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { MoneyAmountInput } from '@/components/ui/MoneyAmountInput';
import { MARKET } from '@/config';
import { projectContributionAmountPresets } from '@/features/projects/project-contribute';
import { useContributeToProject } from '@/features/projects/project-api';
import { useMyWallet } from '@/features/wallet/api';
import { savePendingFollowUp } from '@/features/auth/pending-follow-up';
import { walletLockShortfallMajor, walletTopUpPath } from '@/features/wallet/top-up';
import { formatMoney } from '@/lib/format';
import { isInsufficientWalletBalanceError, toUserMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/cn';
import { toast } from 'sonner';

const INSUFFICIENT_WALLET_MESSAGE =
  'You don\u2019t have enough available money in your wallet. Add money, then try contributing again.';

type InsufficientWalletPrompt = {
  message: string;
  requiredLockMajor: number;
};

type Props = {
  open: boolean;
  projectId: string;
  projectTitle: string;
  minContributionMajor: number;
  maxContributionMajor: number;
  onClose: () => void;
  onContributed?: (amountMajor: number) => void;
  autoSubmitAmountMajor?: number | null;
  onAutoSubmitHandled?: () => void;
};

export function ProjectContributeModal({
  open,
  projectId,
  projectTitle,
  minContributionMajor,
  maxContributionMajor,
  onClose,
  onContributed,
  autoSubmitAmountMajor = null,
  onAutoSubmitHandled,
}: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const autoSubmitAttempted = useRef(false);
  const [amount, setAmount] = useState('');
  const [insufficientWalletPrompt, setInsufficientWalletPrompt] =
    useState<InsufficientWalletPrompt | null>(null);
  const contribute = useContributeToProject();
  const wallet = useMyWallet();
  const amountPresets = useMemo(
    () => projectContributionAmountPresets(minContributionMajor, maxContributionMajor),
    [maxContributionMajor, minContributionMajor],
  );
  const parsedAmount = Number(amount.replace(/[^\d]/g, '')) || null;

  useEffect(() => {
    if (!open) {
      setAmount('');
      autoSubmitAttempted.current = false;
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [open]);

  const openInsufficientWalletFlow = useCallback(
    (requiredLockMajor: number, message: string) => {
      onClose();
      setInsufficientWalletPrompt({ message, requiredLockMajor });
    },
    [onClose],
  );

  const submitAmountMajor = useCallback(
    (major: number) => {
      if (!major || Number.isNaN(major)) {
        toast.warning('Enter a contribution amount');
        return;
      }
      if (major < minContributionMajor) {
        toast.warning(`Minimum contribution is ${formatMoney(minContributionMajor, MARKET.currency)}.`);
        return;
      }
      if (maxContributionMajor > 0 && major > maxContributionMajor) {
        toast.warning(`Maximum contribution is ${formatMoney(maxContributionMajor, MARKET.currency)}.`);
        return;
      }

      if (wallet.isSuccess) {
        const availableMajor = wallet.data.available;
        if (walletLockShortfallMajor(major, availableMajor) > 0) {
          openInsufficientWalletFlow(major, INSUFFICIENT_WALLET_MESSAGE);
          return;
        }
      }

      contribute.mutate(
        { projectId, amountMajor: major },
        {
          onSuccess: () => {
            setAmount('');
            onClose();
            onContributed?.(major);
          },
          onError: (error) => {
            if (isInsufficientWalletBalanceError(error)) {
              openInsufficientWalletFlow(major, toUserMessage(error));
              return;
            }
            toast.error(toUserMessage(error));
          },
        },
      );
    },
    [
      contribute,
      maxContributionMajor,
      minContributionMajor,
      onClose,
      onContributed,
      openInsufficientWalletFlow,
      projectId,
      wallet.data,
      wallet.isSuccess,
    ],
  );

  useEffect(() => {
    if (!open || autoSubmitAmountMajor == null || autoSubmitAttempted.current) return;
    if (!wallet.isSuccess) return;
    autoSubmitAttempted.current = true;
    submitAmountMajor(autoSubmitAmountMajor);
    onAutoSubmitHandled?.();
  }, [autoSubmitAmountMajor, onAutoSubmitHandled, open, submitAmountMajor, wallet.isSuccess]);

  const submit = useCallback(() => {
    const major = Number(amount.replace(/[^\d.]/g, ''));
    submitAmountMajor(major);
  }, [amount, submitAmountMajor]);

  const handleDismiss = useCallback(() => {
    if (contribute.isPending) return;
    onClose();
  }, [contribute.isPending, onClose]);

  return (
    <>
      <VaulSheet
        open={open}
        onClose={handleDismiss}
        dismissible={!contribute.isPending}
        className="max-h-[70dvh]"
      >
        <div className="flex flex-col gap-5">
          <h2 className="text-2xl font-bold text-ink">Contribute</h2>

          <div className="flex flex-col gap-2">
            <div className="rounded-2xl bg-surface px-5 py-4">
              <MoneyAmountInput
                inputRef={inputRef}
                accessibilityLabel="Contribution amount"
                value={amount}
                onChangeText={(text) => setAmount(text.replace(/[^\d]/g, ''))}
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
            {amountPresets.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {amountPresets.map((preset) => {
                  const selected = parsedAmount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      className={cn(
                        'rounded-xl px-4 py-2.5 text-base font-semibold active:opacity-90',
                        selected ? 'border border-active bg-surface text-active' : 'bg-surface text-muted',
                      )}
                      onClick={() => setAmount(String(preset))}
                    >
                      {formatMoney(preset, MARKET.currency)}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <p className="text-sm text-muted">
              Min {formatMoney(minContributionMajor, MARKET.currency)}
              {maxContributionMajor > 0
                ? ` · Max ${formatMoney(maxContributionMajor, MARKET.currency)}`
                : null}
            </p>
          </div>

          {contribute.isError && !isInsufficientWalletBalanceError(contribute.error) ? (
            <p className="text-sm text-danger">{toUserMessage(contribute.error)}</p>
          ) : null}

          <Button
            label={contribute.isPending ? 'Contributing…' : 'Contribute'}
            variant="active"
            size="lg"
            corner="2xl"
            loading={contribute.isPending}
            disabled={contribute.isPending}
            onClick={submit}
          />
        </div>
      </VaulSheet>

      <InsufficientWalletSheet
        open={insufficientWalletPrompt !== null}
        onClose={() => setInsufficientWalletPrompt(null)}
        onAddMoney={() => {
          const prompt = insufficientWalletPrompt;
          if (!prompt) return;
          savePendingFollowUp({
            kind: 'wallet_project_contribute',
            projectId,
            amountMajor: prompt.requiredLockMajor,
          });
          setInsufficientWalletPrompt(null);
          router.push(
            walletTopUpPath({
              returnTo: `/project/${projectId}`,
              requiredLockMajor: prompt.requiredLockMajor,
              availableMajor: wallet.data?.available ?? 0,
            }),
          );
        }}
      />
    </>
  );
}