'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { InlineError } from '@/components/ui/StateView';
import { VaulSheet } from '@/components/ui/VaulSheet';
import {
  MAX_BANK_ACCOUNTS,
  normalizeAccountNumberInput,
  saveBankAccount,
  useMyBankAccounts,
  usePaystackBanks,
  type PaystackBankOption,
} from '@/features/profile/bank-accounts-api';
import { useBankAccountLookup } from '@/features/profile/use-bank-account-lookup';
import { queryKeys } from '@/lib/query/keys';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

export function AddBankAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accounts = useMyBankAccounts();
  const banks = usePaystackBanks();
  const queryClient = useQueryClient();
  const [selectedBank, setSelectedBank] = useState<PaystackBankOption | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const digits = normalizeAccountNumberInput(accountNumber);
  const lookup = useBankAccountLookup({ bankCode: selectedBank?.code ?? null, accountNumber: digits });

  const atLimit = (accounts.data?.length ?? 0) >= MAX_BANK_ACCOUNTS;

  const save = useMutation({
    mutationFn: async () => {
      if (!selectedBank || !lookup.canSave) throw new Error('Resolve the account before saving.');
      return saveBankAccount({
        bankCode: selectedBank.code,
        bankName: selectedBank.name,
        accountNumber: digits,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.bankAccounts });
      toast.success('Bank account saved');
      setSelectedBank(null);
      setAccountNumber('');
      onClose();
    },
    onError: (error) => toast.error(toUserMessage(error)),
  });

  const onSave = () => {
    if (atLimit) {
      toast.error('Remove an account before adding another.');
      return;
    }
    if (!selectedBank) {
      toast.error('Select a bank.');
      return;
    }
    if (digits.length !== 10) {
      toast.error('Enter a 10-digit account number.');
      return;
    }
    if (lookup.state.status === 'not_found' || lookup.state.status === 'provider_error') {
      toast.error(lookup.state.message);
      return;
    }
    if (lookup.state.status !== 'resolved') {
      toast.error('Looking up this account.');
      return;
    }
    const alreadySaved = (accounts.data ?? []).some(
      (account) => account.bank_code === selectedBank.code && account.account_number === digits,
    );
    if (alreadySaved) {
      toast.error('This account is already saved.');
      return;
    }
    save.mutate();
  };

  const close = () => {
    if (save.isPending) return;
    setSelectedBank(null);
    setAccountNumber('');
    save.reset();
    onClose();
  };

  return (
    <VaulSheet
      open={open}
      onClose={close}
      dismissible={!save.isPending}
      elevated
      keyboardAwareFooter
      className="mx-0 max-w-none rounded-t-3xl"
      footer={
        <div className="flex flex-row gap-2">
          <Button label="Close" variant="ghost" className="flex-1" disabled={save.isPending} onClick={close} />
          <Button
            label="Save"
            variant="primary"
            className="flex-1"
            loading={save.isPending}
            onClick={onSave}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-bold text-ink">Add bank account</h2>
        {atLimit ? <p className="text-sm text-muted">Remove an account before adding another.</p> : null}

        <label className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-subtle">Bank</span>
          <select
            className="rounded-2xl border border-hairline bg-surface px-4 py-3 text-base text-ink"
            value={selectedBank?.code ?? ''}
            onChange={(event) => {
              const bank = (banks.data ?? []).find((option) => option.code === event.target.value) ?? null;
              setSelectedBank(bank);
            }}
          >
            <option value="">Select bank</option>
            {(banks.data ?? []).map((bank) => (
              <option key={bank.code} value={bank.code}>
                {bank.name}
              </option>
            ))}
          </select>
        </label>

        <TextField
          label="Account number"
          inputMode="numeric"
          value={digits}
          maxLength={10}
          onChange={(event) => setAccountNumber(normalizeAccountNumberInput(event.target.value))}
        />

        <div className="min-h-8">
          {lookup.state.status === 'loading' ? <p className="text-sm text-subtle">Looking up account…</p> : null}
          {lookup.state.status === 'resolved' ? (
            <p className="text-sm font-semibold text-brand">{lookup.state.accountName}</p>
          ) : null}
          {lookup.state.status === 'not_found' || lookup.state.status === 'provider_error' ? (
            <InlineError message={lookup.state.message} onRetry={() => lookup.retry()} />
          ) : null}
          {save.isError ? <InlineError message={toUserMessage(save.error)} /> : null}
        </div>
      </div>
    </VaulSheet>
  );
}
