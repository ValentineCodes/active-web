'use client';

import { useRouter, useSearchParams } from '@/lib/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/Button';
import {
  readPendingDepositReference,
  readPendingDepositReturnTo,
  verifyWalletDeposit,
  waitForWalletDepositSettlement,
} from '@/features/wallet/deposit-api';
import {
  exitWalletDepositAfterSuccess,
  exitWalletDepositLeaving,
  exitWalletDepositToHome,
  readWalletReturnTo,
  signInAndResumeWalletDeposit,
  walletDepositSignInResumePath,
  WALLET_RETURN_TO_PARAM,
} from '@/features/wallet/deposit-navigation';
import { invalidateWalletQueries } from '@/features/wallet/api';
import { MARKET } from '@/config/index';
import { formatMoney } from '@/lib/format';
import { isInvalidOrExpiredSessionMessage, isNetworkError, toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';
import { koboToMajor } from '@/features/wallet/kobo';

type Phase = 'processing' | 'success' | 'failed' | 'still_processing';

export function WalletDepositSettlement() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const search = useSearchParams();
  const referenceFromRoute =
    search.get('reference') ?? search.get('trxref') ?? readPendingDepositReference();
  const returnTo =
    readWalletReturnTo(search.get(WALLET_RETURN_TO_PARAM) ?? undefined) ??
    readWalletReturnTo(readPendingDepositReturnTo() ?? undefined);

  const [settlementReference] = useState<string | null>(referenceFromRoute);
  const [phase, setPhase] = useState<Phase>(() => (referenceFromRoute ? 'processing' : 'failed'));
  const [error, setError] = useState<Error | null>(() =>
    referenceFromRoute ? null : new Error('Missing payment reference'),
  );
  const [amountMajor, setAmountMajor] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!settlementReference && phase === 'failed') {
      router.replace('/wallet/add');
    }
  }, [router, phase, settlementReference]);

  const applySettlementResult = useCallback(
    async (result: Awaited<ReturnType<typeof waitForWalletDepositSettlement>>) => {
      if (result.wallet_credited) {
        setAmountMajor(koboToMajor(result.amount_kobo));
        setPhase('success');
        await invalidateWalletQueries(queryClient);
        toast.success('Money added');
        return;
      }

      if (result.fulfillment_rejected) {
        setError(
          new Error(
            'We could not match this payment to your deposit. Contact support if you were charged.',
          ),
        );
        setPhase('failed');
        return;
      }

      if (result.timed_out && result.status === 'success') {
        setPhase('still_processing');
        return;
      }

      if (result.deposit_status === 'failed' || result.status === 'failed') {
        setError(new Error('Payment failed. Your wallet was not charged.'));
        setPhase('failed');
        return;
      }

      if (result.status === 'pending' || result.status === 'ongoing' || result.status === 'processing') {
        setPhase('still_processing');
        return;
      }

      setError(new Error('Payment was not confirmed. Your wallet was not charged.'));
      setPhase('failed');
    },
    [queryClient],
  );

  useEffect(() => {
    if (phase !== 'processing' || !settlementReference) return;

    let cancelled = false;

    void (async () => {
      try {
        const result = await waitForWalletDepositSettlement(settlementReference);
        if (cancelled) return;
        await applySettlementResult(result);
      } catch (err) {
        if (cancelled) return;
        const message = isNetworkError(err)
          ? 'You appear to be offline. Check your connection and try again.'
          : toUserMessage(err);
        setError(new Error(message));
        setPhase('failed');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [applySettlementResult, phase, settlementReference]);

  const retryConfirmation = async () => {
    if (!settlementReference) return;
    setRetrying(true);
    setError(null);
    setPhase('processing');
    try {
      const result = await waitForWalletDepositSettlement(settlementReference, {
        maxAttempts: 10,
        intervalMs: 2000,
      });
      await applySettlementResult(result);
    } catch (err) {
      setError(new Error(toUserMessage(err)));
      setPhase('failed');
    } finally {
      setRetrying(false);
    }
  };

  const checkOnce = async () => {
    if (!settlementReference) return;
    setRetrying(true);
    try {
      const result = await verifyWalletDeposit(settlementReference);
      await applySettlementResult({ ...result, timed_out: false });
    } catch (err) {
      setError(new Error(toUserMessage(err)));
      setPhase('failed');
    } finally {
      setRetrying(false);
    }
  };

  const leaveAfterSuccess = () => exitWalletDepositAfterSuccess(router, returnTo);
  const leaveDepositFlow = () => exitWalletDepositLeaving(router, returnTo);

  if (phase === 'processing') {
    return (
      <SettlementCenter title="Payment processing" body="We're confirming your payment with our servers before updating your balance." />
    );
  }

  if (phase === 'still_processing') {
    return (
      <div className="flex flex-1 flex-col gap-4 py-2">
        <SettlementCenter
          title="Still confirming"
          body="Your payment may still be on its way. Your available balance will update only after we confirm it."
        />
        <Button label="Check again" loading={retrying} onClick={() => void checkOnce()} />
        <Button label={returnTo ? 'Back to request' : 'Back to wallet'} variant="secondary" onClick={leaveDepositFlow} />
      </div>
    );
  }

  if (phase === 'failed') {
    const failureMessage = error?.message ?? 'Nothing was added to your wallet.';
    const sessionExpired = isInvalidOrExpiredSessionMessage(failureMessage);
    if (sessionExpired) {
      return (
        <div className="flex flex-1 flex-col gap-4 py-2">
          <div className="rounded-2xl bg-surface p-6 text-center">
            <h2 className="text-base font-semibold text-ink">Payment not confirmed</h2>
            <p className="mt-2 text-sm text-muted">{failureMessage}</p>
          </div>
          <Button
            label="Sign in"
            variant="active"
            size="lg"
            corner="2xl"
            className="w-full"
            onClick={() =>
              void signInAndResumeWalletDeposit(
                router,
                walletDepositSignInResumePath({ returnTo }),
              )
            }
          />
        </div>
      );
    }

    return (
      <div className="flex flex-1 flex-col gap-4 py-2">
        <div className="rounded-2xl bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-ink">Payment not confirmed</h2>
          <p className="mt-2 text-sm text-muted">{failureMessage}</p>
        </div>
        <Button label="Try again" loading={retrying} onClick={() => void retryConfirmation()} />
        <Button label={returnTo ? 'Back to request' : 'Back to wallet'} variant="secondary" onClick={leaveDepositFlow} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4 py-2">
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl bg-surface p-6 text-center">
        <h2 className="text-lg font-semibold text-ink">Payment successful</h2>
        {amountMajor != null ? (
          <p className="text-2xl font-bold text-brand">{formatMoney(amountMajor, MARKET.currency)}</p>
        ) : null}
        <p className="text-sm text-muted">Your available balance has been updated.</p>
      </div>
      <Button label={returnTo ? 'Continue' : 'Back to wallet'} onClick={leaveAfterSuccess} />
      {returnTo ? (
        <button
          type="button"
          onClick={() => exitWalletDepositToHome(router)}
          className="text-center text-sm font-semibold text-brand"
        >
          View wallet
        </button>
      ) : null}
    </div>
  );
}

function SettlementCenter({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl bg-surface px-6 py-12 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="text-sm leading-relaxed text-muted">{body}</p>
    </div>
  );
}
