'use client';

import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRef, useState } from 'react';

import { FlowScreen } from '@/components/layout/FlowScreen';
import { Button } from '@/components/ui/Button';
import { MoneyAmountInput } from '@/components/ui/MoneyAmountInput';
import { InlineError } from '@/components/ui/StateView';
import { MARKET, WALLET } from '@/config/index';
import { initializeWalletDeposit, setCheckoutSession } from '@/features/wallet/deposit-api';
import { validateDepositAmountMajor } from '@/features/wallet/deposit-limits';
import {
  WALLET_RETURN_TO_PARAM,
  buildWalletAddPath,
  readWalletReturnTo,
  signInAndResumeWalletDeposit,
} from '@/features/wallet/deposit-navigation';
import {
  readWalletTopUpPrefill,
  readWalletTopUpShortfall,
  walletTopUpAddSubtitle,
} from '@/features/wallet/top-up';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { isInvalidOrExpiredSessionMessage, toUserMessage } from '@/lib/supabase/errors';

export function WalletAddPage() {
  const router = useRouter();
  const search = useSearchParams();
  const returnTo = readWalletReturnTo(search.get(WALLET_RETURN_TO_PARAM) ?? undefined);
  const prefill = readWalletTopUpPrefill(search.get('prefillAmount') ?? undefined);
  const topUpShortfall = readWalletTopUpShortfall(search.get('topUpShortfall') ?? undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState(() => prefill ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const parsedAmount = Number(amount.replace(/[^\d]/g, ''));
  const hasAmount = parsedAmount > 0;
  const currency = MARKET.currency;

  const sessionExpired = error !== null && isInvalidOrExpiredSessionMessage(toUserMessage(error));

  const goBack = () => {
    if (returnTo) router.replace(returnTo);
    else router.back();
  };

  const payWithPaystack = async () => {
    const validation = validateDepositAmountMajor(parsedAmount);
    if (validation) {
      setValidationError(validation);
      return;
    }
    setValidationError(null);
    setError(null);
    setLoading(true);
    try {
      const result = await initializeWalletDeposit(parsedAmount);
      setCheckoutSession({
        authorizationUrl: result.authorization_url,
        reference: result.reference,
        amountKobo: result.amount_kobo,
        depositId: result.deposit_id,
        amountMajor: parsedAmount,
        returnTo,
      });
      const params = new URLSearchParams();
      if (returnTo) params.set(WALLET_RETURN_TO_PARAM, returnTo);
      const qs = params.toString();
      router.replace(qs ? `/wallet/deposit/checkout?${qs}` : '/wallet/deposit/checkout');
    } catch (err) {
      setError(err instanceof Error ? err : new Error(toUserMessage(err)));
    } finally {
      setLoading(false);
    }
  };

  return (
    <FlowScreen title="Add money" onBack={goBack} bodyClassName="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-3xl font-bold leading-9 text-ink">How much?</h2>
        <p className="text-base text-muted">
          {(topUpShortfall != null ? walletTopUpAddSubtitle(topUpShortfall) : null) ??
            'This money will be available to fund requests.'}
        </p>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.focus()}
        className={cn(
          'flex w-full flex-row items-center rounded-2xl border bg-surface px-5 py-6 text-left',
          hasAmount ? 'border-active' : 'border-hairline',
        )}
      >
        <MoneyAmountInput
          inputRef={inputRef}
          accessibilityLabel="Deposit amount"
          value={amount}
          onChangeText={(text) => {
            setAmount(text.replace(/[^\d]/g, ''));
            setValidationError(null);
            setError(null);
          }}
        />
      </button>

      <div className="flex flex-wrap gap-2">
        {WALLET.addMoneyAmounts.map((preset) => {
          const selected = parsedAmount === preset;
          return (
            <button
              key={preset}
              type="button"
              className={cn(
                'rounded-xl px-4 py-2.5 text-base font-semibold active:opacity-90',
                selected ? 'border border-active bg-surface text-active' : 'bg-surface text-muted',
              )}
              onClick={() => {
                setAmount(String(preset));
                setValidationError(null);
                setError(null);
              }}
            >
              {formatMoney(preset, currency)}
            </button>
          );
        })}
      </div>

      <p className="text-sm text-muted">
        Min {formatMoney(WALLET.depositMinMajor, currency)} · Max {formatMoney(WALLET.depositMaxMajor, currency)}
      </p>

      {validationError ? <InlineError message={validationError} /> : null}
      {error ? <InlineError error={error} hideSignInButton={sessionExpired} /> : null}

      {sessionExpired ? (
        <Button
          label="Sign in"
          variant="active"
          size="lg"
          corner="2xl"
          className="w-full"
          onClick={() =>
            void signInAndResumeWalletDeposit(router, buildWalletAddPath(parsedAmount, returnTo))
          }
        />
      ) : (
        <Button
          label="Fund"
          variant="active"
          size="lg"
          corner="2xl"
          className="w-full"
          disabled={!hasAmount}
          loading={loading}
          onClick={() => void payWithPaystack()}
        />
      )}
    </FlowScreen>
  );
}
