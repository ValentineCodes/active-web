'use client';

import { useState } from 'react';

import { FlowScreen } from '@/components/layout/FlowScreen';
import { AddBankAccountSheet } from '@/components/profile/AddBankAccountSheet';
import { ProfileItemRemoveSheet } from '@/components/profile/ProfileItemRemoveSheet';
import { SavedItemCard } from '@/components/profile/SavedItemCard';
import { ListRowsSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  MAX_BANK_ACCOUNTS,
  useDeleteBankAccount,
  useMyBankAccounts,
  useSetDefaultBankAccount,
  type BankAccount,
} from '@/features/profile/bank-accounts-api';
import { maskBankAccountNumber } from '@/features/profile/bank-account-display';
import { cn } from '@/lib/cn';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

export function BankAccountsPage() {
  const accounts = useMyBankAccounts();
  const setDefault = useSetDefaultBankAccount();
  const remove = useDeleteBankAccount();
  const [pendingRemove, setPendingRemove] = useState<BankAccount | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const confirmRemove = () => {
    if (!pendingRemove) return;
    void remove.mutateAsync(pendingRemove.bank_account_id).then(
      () => {
        setPendingRemove(null);
        toast.success('Account removed');
      },
      (error) => toast.error(toUserMessage(error)),
    );
  };

  if (accounts.isLoading) {
    return (
      <FlowScreen title="Bank accounts" backTo="/profile">
        <ListRowsSkeleton count={2} />
      </FlowScreen>
    );
  }
  if (accounts.isError) {
    return (
      <FlowScreen title="Bank accounts" backTo="/profile">
        <InlineError message={accounts.error instanceof Error ? accounts.error.message : 'Could not load accounts.'} />
      </FlowScreen>
    );
  }

  const rows = accounts.data ?? [];
  const atLimit = rows.length >= MAX_BANK_ACCOUNTS;
  const busy = setDefault.isPending || remove.isPending;

  return (
    <FlowScreen
      title="Bank accounts"
      backTo="/profile"
      bodyClassName="flex flex-col gap-5"
      right={
        <button
          type="button"
          disabled={atLimit}
          onClick={() => setAddOpen(true)}
          className={cn(
            'shrink-0 text-base font-semibold active:opacity-80 disabled:opacity-100',
            atLimit ? 'text-muted' : 'text-active',
          )}
        >
          Add
        </button>
      }
    >
      {rows.length > 0 ? (
        <p className="text-sm font-medium text-subtle">
          {rows.length} of {MAX_BANK_ACCOUNTS} accounts
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState layout="list" icon="wallet-outline" title="No bank accounts" message="Add an account to withdraw earnings." />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const settingThis = setDefault.isPending && setDefault.variables === row.bank_account_id;
            const actions: {
              label: string;
              onClick: () => void;
              tone?: 'active' | 'danger';
              disabled?: boolean;
            }[] = [];
            if (!row.is_default) {
              actions.push({
                label: settingThis ? 'Updating…' : 'Set default',
                tone: 'active',
                disabled: busy,
                onClick: () =>
                  void setDefault.mutateAsync(row.bank_account_id).then(
                    () => toast.success('Default account updated'),
                    (error) => toast.error(toUserMessage(error)),
                  ),
              });
            }
            if (row.can_delete) {
              actions.push({
                label: 'Remove',
                tone: 'danger',
                disabled: busy,
                onClick: () => setPendingRemove(row),
              });
            }
            return (
              <li key={row.bank_account_id}>
                <SavedItemCard
                  icon="wallet-outline"
                  title={row.bank_name}
                  emphasis={maskBankAccountNumber(row.account_number)}
                  subtitle={row.account_name}
                  isDefault={row.is_default}
                  note={
                    row.can_delete
                      ? undefined
                      : 'This account is tied to a withdrawal in progress and cannot be removed yet.'
                  }
                  actions={actions}
                />
              </li>
            );
          })}
        </ul>
      )}

      {atLimit ? (
        <p className="text-center text-sm text-muted">You can save up to {MAX_BANK_ACCOUNTS} accounts.</p>
      ) : null}

      <AddBankAccountSheet open={addOpen} onClose={() => setAddOpen(false)} />

      <ProfileItemRemoveSheet
        open={pendingRemove !== null}
        title="Remove bank account?"
        description={
          pendingRemove
            ? `${pendingRemove.bank_name} (${maskBankAccountNumber(pendingRemove.account_number)}) will be removed from your profile.`
            : ''
        }
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setPendingRemove(null);
        }}
        onConfirm={confirmRemove}
      />
    </FlowScreen>
  );
}
