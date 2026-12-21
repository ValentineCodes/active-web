import { useCallback } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { type Href, router } from 'expo-router';

import { SavedItemCard } from '@/components/profile/SavedItemCard';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { ListRowsSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  formatMaskedAccountNumber,
  MAX_BANK_ACCOUNTS,
  useDeleteBankAccount,
  useMyBankAccounts,
  useSetDefaultBankAccount,
  type BankAccount,
} from '@/features/profile/bank-accounts-api';
import { useQueryErrorToast } from '@/lib/query/use-query-error-toast';
import { usePullToRefresh } from '@/lib/query/use-pull-to-refresh';
import { cn } from '@/lib/cn';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';

export default function BankAccountsScreen() {
  const accounts = useMyBankAccounts();
  useQueryErrorToast(accounts);
  const setDefault = useSetDefaultBankAccount();
  const remove = useDeleteBankAccount();

  const onRefresh = useCallback(async () => {
    await accounts.refetch();
  }, [accounts]);
  const { refreshing, onRefresh: onPullRefresh } = usePullToRefresh(onRefresh);

  const confirmRemove = (row: BankAccount) => {
    Alert.alert(
      'Remove bank account?',
      `${row.bank_name} (${formatMaskedAccountNumber(row.account_number)}) will be removed from your profile.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void remove.mutateAsync(row.bank_account_id).then(
              () => showAppToast('Account removed'),
              (error) => showAppToast(toUserMessage(error), 'warning'),
            );
          },
        },
      ],
    );
  };

  if (accounts.isPending) {
    return (
      <Screen edges={['top']}>
        <Header title="Bank accounts" onBack={() => router.back()} />
        <ListRowsSkeleton count={2} />
      </Screen>
    );
  }

  const rows = accounts.data ?? [];
  const atLimit = rows.length >= MAX_BANK_ACCOUNTS;
  const busy = setDefault.isPending || remove.isPending;

  return (
    <Screen edges={['top', 'bottom']}>
      <Header
        title="Bank accounts"
        className="pl-4 pr-5"
        onBack={() => router.back()}
        right={
          <Pressable
            disabled={atLimit}
            onPress={() => router.push('/profile/bank-accounts/add' as Href)}
            accessibilityRole="button"
            accessibilityState={{ disabled: atLimit }}
          >
            <Text className={cn('text-base font-semibold', atLimit ? 'text-muted' : 'text-active')}>
              Add
            </Text>
          </Pressable>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-5 pb-8 pt-2"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} />}
      >
        {rows.length > 0 ? (
          <Text className="text-sm font-medium text-subtle">
            {rows.length} of {MAX_BANK_ACCOUNTS} accounts
          </Text>
        ) : null}

        {accounts.isError ? <InlineError error={accounts.error} /> : null}

        {rows.length === 0 ? (
          <EmptyState
            layout="list"
            icon="wallet-outline"
            title="No bank accounts yet"
            message="Add a Nigerian bank account to receive withdrawals."
          />
        ) : (
          <View className="gap-3">
            {rows.map((row) => {
              const settingThis = setDefault.isPending && setDefault.variables === row.bank_account_id;
              const actions: {
                label: string;
                onPress: () => void;
                tone?: 'active' | 'danger';
                disabled?: boolean;
              }[] = [];
              if (!row.is_default) {
                actions.push({
                  label: settingThis ? 'Updating…' : 'Set default',
                  tone: 'active',
                  disabled: busy,
                  onPress: () => {
                    void setDefault.mutateAsync(row.bank_account_id).then(
                      () => showAppToast('Default account updated'),
                      (error) => showAppToast(toUserMessage(error), 'warning'),
                    );
                  },
                });
              }
              if (row.can_delete) {
                actions.push({
                  label: 'Remove',
                  tone: 'danger',
                  disabled: busy,
                  onPress: () => confirmRemove(row),
                });
              }
              return (
                <SavedItemCard
                  key={row.bank_account_id}
                  icon="wallet-outline"
                  title={row.bank_name}
                  emphasis={formatMaskedAccountNumber(row.account_number)}
                  subtitle={row.account_name}
                  isDefault={row.is_default}
                  note={
                    row.can_delete
                      ? undefined
                      : 'This account is tied to a withdrawal in progress and cannot be removed yet.'
                  }
                  actions={actions}
                />
              );
            })}
          </View>
        )}

        {atLimit ? (
          <Text className="text-center text-sm text-muted">
            You can save up to {MAX_BANK_ACCOUNTS} accounts.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
